/**
 * 命名风格转换引擎（无词典依赖）
 * - 输入分段：连续中文段（交给远程翻译）+ 英文/数字段（驼峰拆分）
 * - 命名风格转换：camel / pascal / upper-snake / snake / kebab
 */

// ===== 命名风格枚举 =====
export enum NamingStyle {
  /** 小驼峰（变量/方法）: userName */
  CamelCase = 'camel',
  /** 大驼峰（类名）: UserName */
  PascalCase = 'pascal',
  /** 全大写下划线（常量）: USER_NAME */
  UpperSnake = 'upper-snake',
  /** 小写下划线: user_name */
  SnakeCase = 'snake',
  /** 中划线（项目名）: user-name */
  KebabCase = 'kebab',
}

// ===== 输入分段结果 =====
export interface Segment {
  /** 原始片段 */
  raw: string;
  /** 片段类型：中文段（需远程翻译）/ 英文段（直接可用） */
  kind: 'zh' | 'en';
}

// ===== 词元结果 =====
export interface TokenResult {
  /** 原始片段 */
  raw: string;
  /** 翻译/归一化后的英文词 */
  english: string;
  /** 是否成功翻译（英文段为 false，但非未知） */
  matched: boolean;
  /** 是否为未知片段占位 */
  unknown: boolean;
  /** 保留大小写（如 DTO/VO/DAO 等缩写后缀） */
  preserveCase?: boolean;
}

/**
 * 将输入拆分为翻译单元：
 * - 连续中文字符 → zh 段（整段交给远程翻译，由 API 决定词边界）
 * - 连续英文/数字 → 按驼峰边界拆成多个 en 段（userName → user + Name）
 * - 空白/标点跳过（作为自然分隔符）
 */
export function segmentize(input: string): Segment[] {
  const segments: Segment[] = [];
  const text = input.trim();
  let i = 0;

  while (i < text.length) {
    const ch = text[i];

    // 中文段：收集连续中文字符（含全角标点按分隔符处理）
    if (/[\u4e00-\u9fff]/.test(ch)) {
      let j = i;
      while (j < text.length && /[\u4e00-\u9fff]/.test(text[j])) j++;
      segments.push({ raw: text.slice(i, j), kind: 'zh' });
      i = j;
      continue;
    }

    // 英文/数字段：收集后按驼峰拆分（保留缩写，如 HTMLParser）
    if (/[a-zA-Z0-9]/.test(ch)) {
      let j = i;
      while (j < text.length && /[a-zA-Z0-9_]/.test(text[j])) j++;
      for (const part of splitCamelCase(text.slice(i, j))) {
        segments.push({ raw: part, kind: 'en' });
      }
      i = j;
      continue;
    }

    // 其他字符（空白、标点）：分隔符，跳过
    i++;
  }

  return segments;
}

/**
 * 将远程翻译返回的英文拆分为单词数组（小写）
 * "user name" → [user, name]；"expireTime" → [expire, time]
 */
export function splitEnglishWords(english: string): string[] {
  const words: string[] = [];
  for (const part of english.split(/\s+/)) {
    for (const piece of splitCamelCase(part)) {
      const normalized = piece.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      if (normalized) words.push(normalized);
    }
  }
  return words;
}

/**
 * 拆分驼峰字符串为单词数组（保留缩写）
 * userName → ['user', 'Name']；HTMLParser → ['HTML', 'Parser']
 */
function splitCamelCase(word: string): string[] {
  const parts: string[] = [];
  let current = '';
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    if (i > 0 && /[A-Z]/.test(ch) && /[a-z]/.test(word[i - 1])) {
      parts.push(current);
      current = ch;
    } else if (
      i > 0 &&
      /[A-Z]/.test(ch) &&
      i + 1 < word.length &&
      /[a-z]/.test(word[i + 1]) &&
      /[A-Z]/.test(word[i - 1])
    ) {
      parts.push(current);
      current = ch;
    } else {
      current += ch;
    }
  }
  if (current) parts.push(current);
  return parts;
}

/**
 * 将 token 数组转换为指定命名风格的字符串
 * preserveCase 的 token（DTO/VO/DO/DAO）在驼峰风格下保留原大小写，
 * 在下划线/中划线风格下转为小写（USER_DTO 可读性优于 USER_Dto）。
 */
export function toNamingStyle(tokens: TokenResult[], style: NamingStyle): string {
  const effective = tokens.filter(t => t.english && !t.unknown);
  if (effective.length === 0) return '';

  const renderWord = (token: TokenResult, isFirst: boolean): string => {
    if (style === NamingStyle.UpperSnake) return token.english.toUpperCase();
    if (style === NamingStyle.SnakeCase || style === NamingStyle.KebabCase) return token.english.toLowerCase();
    // CamelCase / PascalCase
    if (token.preserveCase) return token.english;
    if (isFirst && style === NamingStyle.CamelCase) return token.english.toLowerCase();
    return capitalize(token.english);
  };

  const separator =
    style === NamingStyle.UpperSnake || style === NamingStyle.SnakeCase
      ? '_'
      : style === NamingStyle.KebabCase
        ? '-'
        : '';
  return effective.map((t, i) => renderWord(t, i === 0)).join(separator);
}

function capitalize(word: string): string {
  if (!word) return '';
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}
