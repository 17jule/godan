/**
 * 布尔语义检测（轻量本地规则，仅检测中文布尔标记，翻译本体走远程 API）
 *
 * 检测策略（顺序执行，命中即停）：
 * 1. 句首布尔问词：是否 / 能否 / 可否 → 剥离后翻译剩余部分（「是否有效」→ 翻译「有效」）
 * 2. 否定前缀：未 / 非 / 无 + 状态词 → 翻译状态词，前缀转 not/un
 * 3. 形容词/状态词表：有效 / 可见 / 成功 … → 整体翻译，标记布尔语义（「有效」不加问词）
 */

// 句首布尔问词（剥离后翻译剩余部分）
const QUESTION_PREFIXES = ['是否', '能否', '可否'];
// 否定前缀（「未删除」→ notDeleted）
const NEGATIVE_PREFIXES = ['未', '非', '无'];
// 状态词表（整词作为布尔主体，仅用于识别，翻译仍走远程 API）
const STATE_WORDS = [
  '有效', '无效', '可用', '不可用', '可见', '不可见',
  '成功', '失败', '存在', '完成', '未完成', '允许', '禁止',
  '已删除', '已启用', '已禁用', '为空', '非空', '必填', '可选',
  '只读', '可写', '过期', '通过', '拒绝', '匹配', '合法', '非法',
  '正确', '错误', '安全', '稳定', '活跃', '在线', '离线',
  '公开', '私有', '匿名', '实名', '默认', '自定义', '主要', '次要',
  '临时', '永久', '手动', '自动', '强制', '启用', '禁用',
];

export interface BooleanDetectResult {
  /** 是否检测到布尔语义 */
  isBoolean: boolean;
  /** 用于远程翻译的文本（已剥离布尔标记） */
  translateText: string;
  /** 否定标记前缀（如 not），无则为 null */
  negation: string | null;
}

/**
 * 检测布尔语义并准备翻译文本（同步规则，不产生网络请求）
 */
export function detectBoolean(text: string): BooleanDetectResult {
  const trimmed = text.trim();

  // 1. 句首问词：「是否有效」→ 翻译「有效」
  for (const prefix of QUESTION_PREFIXES) {
    if (trimmed.startsWith(prefix) && trimmed.length > prefix.length) {
      return { isBoolean: true, translateText: trimmed.slice(prefix.length), negation: null };
    }
  }

  // 2. 否定前缀 + 状态词：「未删除」→ notDeleted
  for (const neg of NEGATIVE_PREFIXES) {
    if (trimmed.startsWith(neg) && trimmed.length > neg.length) {
      const body = trimmed.slice(neg.length);
      if (STATE_WORDS.includes(body)) {
        return { isBoolean: true, translateText: body, negation: 'not' };
      }
    }
  }

  // 3. 状态词表整体匹配：「有效」→ 翻译「有效」，标记布尔语义（不加 is 前缀，
  //    因为「有效」本身已是布尔词，加 is 会变成 isValid 仍合理 → 交由前缀策略决定）
  if (STATE_WORDS.includes(trimmed)) {
    return { isBoolean: true, translateText: trimmed, negation: null };
  }

  return { isBoolean: false, translateText: trimmed, negation: null };
}
