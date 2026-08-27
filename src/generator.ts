/**
 * 变量名生成器核心逻辑（远程翻译统一入口）
 *
 * 流程：
 * 1. detectBoolean() 剥离中文布尔标记，得到「待翻译文本」+ 布尔语义
 * 2. segmentize() 将待翻译文本切分为 zh/en 段
 * 3. 对每个 zh 段调用 translate()（缓存→有道→iciba），英文段直接拆分单词
 * 4. 合并词元 → 应用布尔前缀 / 类型后缀 → toNamingStyle()
 */

import { segmentize, splitEnglishWords, TokenResult, NamingStyle, toNamingStyle } from './naming';
import { detectBoolean } from './boolean';
import { translate, TranslateResult } from './translator';
import { normalizeTranslation } from './normalize';

// ===== 布尔前缀策略 =====
export enum BoolPrefix {
  /** 不加前缀（POJO 字段，阿里规范）: valid */
  None = 'none',
  /** is 前缀（方法/局部变量）: isValid */
  Is = 'is',
  /** has 前缀（持有某数据）: hasPermission */
  Has = 'has',
  /** can 前缀（能否执行动作）: canRemove */
  Can = 'can',
}

// ===== 类型后缀 =====
export enum TypeSuffix {
  None = 'none',
  List = 'List',
  Set = 'Set',
  Map = 'Map',
  Array = 'Array',
  Count = 'Count',
  Time = 'Time',
  Flag = 'Flag',
  Dto = 'DTO',
  Vo = 'VO',
  Do = 'DO',
  Dao = 'DAO',
}

// ===== 生成选项 =====
export interface GenerateOptions {
  /** 命名风格，默认小驼峰 */
  style: NamingStyle;
  /** 布尔前缀策略 */
  boolPrefix: BoolPrefix;
  /** 类型后缀 */
  typeSuffix: TypeSuffix;
  /** 单次翻译超时(ms)，默认 5000 */
  timeout: number;
}

export const DEFAULT_OPTIONS: GenerateOptions = {
  style: NamingStyle.CamelCase,
  boolPrefix: BoolPrefix.Is,
  typeSuffix: TypeSuffix.None,
  timeout: 5000,
};

// ===== 生成结果 =====
export interface GenerateResult {
  /** 最终变量名 */
  name: string;
  /** 各风格输出 */
  variants: Record<string, string>;
  /** 词元明细 */
  tokens: TokenResult[];
  /** 实际触发的远程翻译记录（source != cache） */
  translated: Array<{ word: string; english: string; source: string }>;
  /** 未识别的片段（需人工处理） */
  unknown: string[];
  /** 是否为布尔语义 */
  isBoolean: boolean;
}

/**
 * 主入口：中文/英文/混合输入 → Java 变量名
 */
export async function generate(
  input: string,
  options?: Partial<GenerateOptions>
): Promise<GenerateResult> {
  const opts: GenerateOptions = { ...DEFAULT_OPTIONS, ...options };

  // 1. 布尔检测（本地规则，无网络）
  const boolDetect = detectBoolean(input);

  // 2. 分段
  const segments = segmentize(boolDetect.translateText);

  // 3. 翻译每个中文段；英文段拆词
  const tokens: TokenResult[] = [];
  const translated: Array<{ word: string; english: string; source: string }> = [];
  const unknown: string[] = [];

  for (const seg of segments) {
    if (seg.kind === 'en') {
      // 英文段：按驼峰边界拆分
      for (const word of splitEnglishWords(seg.raw)) {
        tokens.push({ raw: seg.raw, english: word, matched: true, unknown: false });
      }
    } else {
      // 中文段：走远程翻译 + 规范化后处理
      const result = await translate(seg.raw, opts.timeout);
      if (result) {
        if (result.source !== 'cache') {
          translated.push({ word: seg.raw, english: result.english, source: result.source });
        }
        // 关键：将自然语言翻译规范化为 Java 变量名片段
        const normalizedWords = normalizeTranslation(result.english);
        if (normalizedWords.length > 0) {
          for (const word of normalizedWords) {
            tokens.push({ raw: seg.raw, english: word, matched: true, unknown: false });
          }
        } else {
          // 规范化后全部被过滤（极端情况），保留原始拆分
          for (const word of splitEnglishWords(result.english)) {
            tokens.push({ raw: seg.raw, english: word, matched: true, unknown: false });
          }
        }
      } else {
        unknown.push(seg.raw);
        tokens.push({ raw: seg.raw, english: `[${seg.raw}]`, matched: false, unknown: true });
      }
    }
  }

  // 4. 否定前缀插入（如 notDeleted）
  let finalTokens = tokens;
  if (boolDetect.negation) {
    finalTokens = [
      { raw: '', english: boolDetect.negation, matched: false, unknown: false },
      ...tokens,
    ];
  }

  // 5. 布尔前缀（仅在检测到布尔语义且非 none 时追加）
  if (boolDetect.isBoolean && opts.boolPrefix !== BoolPrefix.None) {
    finalTokens = applyBoolPrefix(finalTokens, opts.boolPrefix);
  }

  // 6. 类型后缀
  if (opts.typeSuffix !== TypeSuffix.None) {
    const suffixStr = opts.typeSuffix;
    const ACRONYM_SUFFIXES = ['DTO', 'VO', 'DO', 'DAO'];
    finalTokens = [
      ...finalTokens,
      {
        raw: suffixStr,
        english: suffixStr,
        matched: false,
        unknown: false,
        preserveCase: ACRONYM_SUFFIXES.includes(suffixStr),
      },
    ];
  }

  // 7. 各风格输出
  const variants: Record<string, string> = {};
  for (const style of Object.values(NamingStyle)) {
    variants[style] = toNamingStyle(finalTokens, style as NamingStyle);
  }

  return {
    name: toNamingStyle(finalTokens, opts.style),
    variants,
    tokens: finalTokens,
    translated,
    unknown: [...new Set(unknown)],
    isBoolean: boolDetect.isBoolean,
  };
}

/**
 * 在 token 列表头部插入布尔前缀（避免与已有 is/has/can 重复）
 */
function applyBoolPrefix(tokens: TokenResult[], prefix: BoolPrefix): TokenResult[] {
  const existingPrefixes = ['is', 'has', 'can'];
  const firstWord = tokens.find(t => t.english && !t.unknown)?.english.toLowerCase() || '';
  if (existingPrefixes.includes(firstWord)) return tokens;

  return [{ raw: '', english: prefix, matched: false, unknown: false }, ...tokens];
}
