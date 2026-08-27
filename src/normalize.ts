/**
 * Java 命名规范化后处理模块
 *
 * 将远程 API 返回的自然语言英文翻译转换为符合 Java 命名规范的变量名片段。
 * 参考规范：https://www.cnblogs.com/liqiangchn/p/12000361.html
 *
 * 核心规则：
 * 1. 去除冠词/介词/连词等停用词（the, a, an, of, for, in, on, to, and, or, with...）
 * 2. 过滤 Java 关键字和 JDK 常见类名
 * 3. 缩写规范化：≤3字母全大写（XML/URL/ID），>3字母首字母大写（Http/Json）
 * 4. 过滤单字符词（除非是公认缩写如 i/j/k/x/y/z）
 * 5. 去除非字母数字字符
 * 6. 去重连续相同词
 */

// ===== 停用词表（冠词/介词/连词/助动词/代词等）=====
const STOP_WORDS: Record<string, true> = {
  // 冠词
  the: true, a: true, an: true,
  // 介词
  of: true, for: true, in: true, on: true, to: true, at: true, by: true,
  from: true, with: true, into: true, about: true, between: true,
  through: true, during: true, before: true, after: true, above: true,
  below: true, under: true, over: true, up: true, down: true, out: true,
  off: true, upon: true, within: true, without: true, along: true,
  across: true, against: true, among: true, around: true, behind: true,
  beneath: true, beside: true, beyond: true, near: true, toward: true,
  towards: true, onto: true, per: true, via: true,
  // 连词
  and: true, or: true, but: true, nor: true, yet: true, so: true,
  // 助动词/系动词
  is: true, are: true, was: true, were: true, be: true, been: true,
  being: true, have: true, has: true, had: true, do: true, does: true,
  did: true, will: true, would: true, shall: true, should: true,
  may: true, might: true, must: true, can: true, could: true,
  // 代词/限定词
  that: true, this: true, these: true, those: true, it: true, its: true,
  // 其他高频无意义词
  as: true, if: true, then: true, than: true, also: true, just: true,
  only: true, both: true, each: true, every: true, all: true, any: true,
  some: true, such: true, no: true, not: true, very: true, too: true,
  here: true, there: true, where: true, when: true, how: true, what: true,
  which: true, who: true, whom: true, whose: true, why: true,
};

// ===== Java 关键字 =====
const JAVA_KEYWORDS: Record<string, true> = {
  abstract: true, assert: true, boolean: true, break: true, byte: true,
  case: true, catch: true, char: true, class: true, const: true,
  continue: true, default: true, do: true, double: true, else: true,
  enum: true, extends: true, final: true, finally: true, float: true,
  for: true, goto: true, if: true, implements: true, import: true,
  instanceof: true, int: true, interface: true, long: true, native: true,
  new: true, package: true, private: true, protected: true, public: true,
  return: true, short: true, static: true, strictfp: true, super: true,
  switch: true, synchronized: true, this: true, throw: true, throws: true,
  transient: true, try: true, void: true, volatile: true, while: true,
  // 字面量
  true: true, false: true, null: true,
};

// ===== JDK 常见类名（避免重名）=====
const JDK_CLASS_NAMES: Record<string, true> = {
  string: true, integer: true, long: true, double: true, float: true,
  boolean: true, byte: true, short: true, char: true, object: true,
  class: true, system: true, thread: true, runnable: true, exception: true,
  error: true, throwable: true, runtime: true, process: true,
  list: true, arraylist: true, linkedlist: true, set: true, hashset: true,
  treeset: true, map: true, hashmap: true, treemap: true, linkedhashmap: true,
  queue: true, deque: true, stack: true, vector: true,
  collection: true, collections: true, arrays: true,
  iterator: true, iterable: true, comparable: true, comparator: true,
  optional: true, stream: true, collector: true,
  file: true, path: true, paths: true, files: true,
  inputstream: true, outputstream: true, reader: true, writer: true,
  bufferedReader: true, bufferedWriter: true,
  date: true, calendar: true, timezone: true,
  pattern: true, matcher: true, regex: true,
  atomicinteger: true, atomiclong: true, atomicboolean: true,
  concurrent: true, future: true, callable: true, executor: true,
};

// ===== 允许的单词符（循环变量等）=====
const ALLOWED_SINGLE_CHARS: Record<string, true> = {
  i: true, j: true, k: true, x: true, y: true, z: true,
  e: true, t: true, n: true, m: true, r: true, s: true, v: true,
};

/**
 * 将远程翻译返回的原始英文文本规范化为 Java 变量名片段数组
 *
 * @param rawEnglish 远程 API 返回的英文，如 "cache expiration time" 或 "state of payment"
 * @returns 规范化后的单词数组，如 ["cache", "expiration", "time"]
 */
export function normalizeTranslation(rawEnglish: string): string[] {
  // 1. 清理非字母数字字符，转小写
  const cleaned = rawEnglish
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .toLowerCase()
    .trim();

  if (!cleaned) return [];

  // 2. 拆分为单词
  const rawWords = cleaned.split(/\s+/).filter(Boolean);

  // 3. 逐词过滤 + 规范化
  const result: string[] = [];
  for (const word of rawWords) {
    // 跳过空词
    if (!word) continue;

    // 跳过停用词
    if (STOP_WORDS[word]) continue;

    // 跳过 Java 关键字
    if (JAVA_KEYWORDS[word]) continue;

    // 跳过 JDK 类名
    if (JDK_CLASS_NAMES[word]) continue;

    // 跳过单字符（除允许的循环变量外）
    if (word.length === 1 && !ALLOWED_SINGLE_CHARS[word]) continue;

    // 缩写规范化：≤3字母保持原样（通常已是小写），>3字母不变
    // （大小写由 toNamingStyle 统一处理，这里只确保词汇本身合法）

    // 去重：与前一个词相同则跳过
    if (result.length > 0 && result[result.length - 1] === word) continue;

    result.push(word);
  }

  return result;
}
