/**
 * 远程翻译模块 — 参考 afc163/fanyi 项目
 * 翻译源优先级：本地缓存 → 有道词典 (youdao) → iciba
 * 所有中文→英文翻译统一走此模块，无离线词典
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import path from 'path';

// ===== 缓存 =====
const CACHE_DIR = path.resolve(homedir(), '.config', 'java-var-gen');
const CACHE_PATH = path.resolve(CACHE_DIR, 'cache.json');
const CACHE_MAX = 2000;

function loadCache(): Record<string, string> {
  if (!existsSync(CACHE_PATH)) return {};
  try {
    return JSON.parse(readFileSync(CACHE_PATH, 'utf-8'));
  } catch {
    return {};
  }
}

function saveCache(word: string, english: string): void {
  const cache = loadCache();
  cache[word] = english;
  // 超出容量时淘汰最早写入的 1/4
  const keys = Object.keys(cache);
  if (keys.length > CACHE_MAX) {
    const removeCount = Math.floor(CACHE_MAX / 4);
    for (const key of keys.slice(0, removeCount)) {
      delete cache[key];
    }
  }
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2));
}

// ===== 有道词典（中文→英文）=====
const YOUDAO_URL = 'http://dict.youdao.com/jsonapi?q=';

interface YoudaoCeWord {
  returnPhrase?: string | { l?: { i?: string } };
  trs?: Array<{
    tr?: Array<{
      l?: {
        i?: Array<string | { '#text'?: string }>;
        '#tran'?: string;
      };
    }>;
  }>;
}

interface YoudaoResult {
  ce?: { word?: YoudaoCeWord[] };
}

/**
 * 从有道 jsonapi 提取英文翻译（仅保留纯英文结果）
 */
async function fetchYoudao(word: string, timeoutMs: number): Promise<string | null> {
  const encoded = encodeURIComponent(word);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${YOUDAO_URL}${encoded}`, { signal: controller.signal });
    if (!response.ok) return null;

    const data = (await response.json()) as YoudaoResult;
    const entries = data.ce?.word;
    if (!entries?.length) return null;

    const entry = entries[0];
    const translations: string[] = [];

    for (const tr of entry.trs || []) {
      for (const item of tr.tr || []) {
        const parts = (item.l?.i || [])
          .map(p => (typeof p === 'string' ? p : p['#text'] || ''))
          .filter(Boolean);
        const text = parts.join(' ');
        // 只保留纯英文/空格的翻译，过滤含中文的结果
        if (text && /^[a-zA-Z\s.,'-]+$/.test(text.trim())) {
          translations.push(text.trim());
        }
      }
    }

    if (translations.length === 0) return null;

    // 取第一个最短的翻译（通常最适合做变量名）
    translations.sort((a, b) => a.length - b.length);
    return translations[0].toLowerCase().replace(/[^a-z\s]/g, '').trim();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ===== 复合短语拆分翻译 =====

/**
 * 中文分词边界点（常见编程词汇边界）
 * 当整句翻译失败时，按这些边界将输入拆成子词分别翻译
 */
const WORD_BOUNDARIES = [
  '时间', '日期', '名称', '名字', '地址', '电话', '手机', '邮箱',
  '状态', '类型', '编码', '代码', '数量', '金额', '价格', '费用',
  '信息', '数据', '内容', '描述', '备注', '标题', '摘要', '标签',
  '用户', '客户', '会员', '员工', '管理员', '角色', '权限',
  '订单', '商品', '产品', '购物车', '支付', '退款', '交易',
  '文件', '图片', '视频', '文档', '附件',
  '缓存', '会话', '令牌', '密钥', '配置', '参数', '设置',
  '请求', '响应', '回调', '事件', '消息', '通知',
  '开始', '结束', '创建', '更新', '删除', '保存', '加载',
  '过期', '有效', '失效', '启用', '禁用', '开启', '关闭',
  '详情', '列表', '记录', '明细', '项', '条目',
];

/**
 * 将复合中文短语按已知词汇边界拆分为子词数组
 * "缓存过期时间" → ["缓存", "过期", "时间"]
 */
function splitChinesePhrase(phrase: string): string[] {
  const parts: string[] = [];
  let i = 0;
  while (i < phrase.length) {
    let bestLen = 0;
    for (const boundary of WORD_BOUNDARIES) {
      if (phrase.startsWith(boundary, i) && boundary.length > bestLen) {
        bestLen = boundary.length;
      }
    }
    if (bestLen > 0) {
      parts.push(phrase.slice(i, i + bestLen));
      i += bestLen;
    } else {
      // 单字兜底
      parts.push(phrase[i]);
      i++;
    }
  }
  return parts.filter(p => p.trim().length > 0);
}

/**
 * 复合短语翻译：拆分子词 → 逐个翻译 → 拼接
 * 仅在有道词条和 iciba 都返回空时调用
 */
async function translateCompound(
  phrase: string,
  timeoutMs: number
): Promise<string | null> {
  const subWords = splitChinesePhrase(phrase);
  if (subWords.length <= 1) return null; // 无法再拆，放弃

  const englishParts: string[] = [];
  for (const sub of subWords) {
    // 每个子词走完整翻译链（缓存→有道→iciba），但不递归调用自身
    const cache = loadCache();
    if (cache[sub]) {
      englishParts.push(cache[sub]);
      continue;
    }
    const youdaoResult = await fetchYoudao(sub, timeoutMs);
    if (youdaoResult) {
      saveCache(sub, youdaoResult);
      englishParts.push(youdaoResult);
      continue;
    }
    const icibaResult = await fetchIciba(sub, timeoutMs);
    if (icibaResult) {
      saveCache(sub, icibaResult);
      englishParts.push(icibaResult);
      continue;
    }
    // 子词也无法翻译，标记为占位
    englishParts.push(`[${sub}]`);
  }

  // 过滤掉未翻译的占位符
  const validParts = englishParts.filter(p => !p.startsWith('['));
  if (validParts.length === 0) return null;
  return validParts.join(' ');
}

// ===== iciba（中文→英文，备用源）=====
const ICIBA_URL =
  'https://dict-mobile.iciba.com/interface/index.php?c=word&m=getsuggest&nums=5&is_need_mean=1&word=';

interface IcibaMeanItem {
  part?: string;
  means?: string[];
}

interface IcibaItem {
  key?: string;
  means?: IcibaMeanItem[];
  paraphrase?: string;
}

/**
 * 从 iciba suggest API 提取英文翻译
 */
async function fetchIciba(word: string, timeoutMs: number): Promise<string | null> {
  const encoded = encodeURIComponent(word);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${ICIBA_URL}${encoded}`, { signal: controller.signal });
    if (!response.ok) return null;

    const result = (await response.json()) as { message?: IcibaItem[] };
    if (!result.message?.length) return null;

    // 取第一个纯英文的 key 作为翻译结果
    for (const item of result.message) {
      if (item.key && /^[a-zA-Z\s'-]+$/.test(item.key.trim())) {
        return item.key.trim().toLowerCase();
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ===== 对外接口 =====
export interface TranslateResult {
  /** 翻译得到的英文 */
  english: string;
  /** 翻译来源：cache | youdao | iciba */
  source: 'cache' | 'youdao' | 'iciba';
}

/**
 * 翻译中文为英文（唯一入口）
 * 优先级：本地缓存 → 有道词条 → iciba → 复合短语拆分翻译
 * @param word 中文词或短语
 * @param timeoutMs 单个请求超时时间，默认 5 秒
 */
export async function translate(
  word: string,
  timeoutMs = 5000
): Promise<TranslateResult | null> {
  const trimmed = word.trim();
  if (!trimmed) return null;

  // 纯英文输入直接返回
  if (/^[a-zA-Z\s'-]+$/.test(trimmed)) {
    return { english: trimmed.toLowerCase(), source: 'cache' };
  }

  // 1. 查缓存
  const cache = loadCache();
  if (cache[trimmed]) {
    return { english: cache[trimmed], source: 'cache' };
  }

  // 2. 有道词条（单词级）
  const youdaoResult = await fetchYoudao(trimmed, timeoutMs);
  if (youdaoResult) {
    saveCache(trimmed, youdaoResult);
    return { english: youdaoResult, source: 'youdao' };
  }

  // 3. iciba suggest
  const icibaResult = await fetchIciba(trimmed, timeoutMs);
  if (icibaResult) {
    saveCache(trimmed, icibaResult);
    return { english: icibaResult, source: 'iciba' };
  }

  // 4. 复合短语拆分翻译（将长中文拆成子词逐个翻译后拼接）
  const compoundResult = await translateCompound(trimmed, timeoutMs);
  if (compoundResult) {
    saveCache(trimmed, compoundResult);
    return { english: compoundResult, source: 'youdao' };
  }

  return null;
}
