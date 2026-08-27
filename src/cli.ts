#!/usr/bin/env node

/**
 * jvar — Java 变量名生成器 CLI（统一远程翻译）
 *
 * 用法：
 *   jvar <中文描述>           → 默认输出小驼峰 + 所有风格变体
 *   jvar <中文> -s pascal     → 仅输出大驼峰
 *   jvar <中文> --bool is     → 布尔模式（is前缀）
 *   jvar <中文> --type list   → 带类型后缀
 *   jvar <中文> --json        → JSON 格式输出
 */

import { Command } from 'commander';
import { generate, BoolPrefix, TypeSuffix } from './generator';
import type { GenerateResult } from './generator';
import { NamingStyle } from './naming';

const STYLE_MAP: Record<string, NamingStyle> = {
  camel: NamingStyle.CamelCase,
  pascal: NamingStyle.PascalCase,
  snake: NamingStyle.SnakeCase,
  'upper-snake': NamingStyle.UpperSnake,
  kebab: NamingStyle.KebabCase,
};

const BOOL_PREFIX_MAP: Record<string, BoolPrefix> = {
  none: BoolPrefix.None,
  is: BoolPrefix.Is,
  has: BoolPrefix.Has,
  can: BoolPrefix.Can,
};

const TYPE_SUFFIX_MAP: Record<string, TypeSuffix> = {
  none: TypeSuffix.None,
  list: TypeSuffix.List,
  set: TypeSuffix.Set,
  map: TypeSuffix.Map,
  array: TypeSuffix.Array,
  count: TypeSuffix.Count,
  time: TypeSuffix.Time,
  flag: TypeSuffix.Flag,
  dto: TypeSuffix.Dto,
  vo: TypeSuffix.Vo,
  do: TypeSuffix.Do,
  dao: TypeSuffix.Dao,
};

const program = new Command();

program
  .name('jvar')
  .description('Java 变量名生成器 — 中文输入，输出符合 Java 规范的变量名')
  .version('1.0.0')
  .argument('<text>', '中文/英文/混合描述，如 "用户名"、"用户列表"、"是否有效"')
  .option('-s, --style <style>', `命名风格: ${Object.keys(STYLE_MAP).join(', ')}`, 'camel')
  .option('--bool <prefix>', `布尔前缀: ${Object.keys(BOOL_PREFIX_MAP).join(', ')}`, 'is')
  .option('--type <suffix>', `类型后缀: ${Object.keys(TYPE_SUFFIX_MAP).join(', ')}`, 'none')
  .option('--json', '以 JSON 格式输出完整结果')
  .option('-t, --timeout <ms>', '远程翻译超时(ms)', '5000')
  .action(async (text: string, options: { style: string; bool: string; type: string; json?: boolean; timeout: string }) => {
    const style = STYLE_MAP[options.style] || NamingStyle.CamelCase;
    const boolPrefix = BOOL_PREFIX_MAP[options.bool] || BoolPrefix.Is;
    const typeSuffix = TYPE_SUFFIX_MAP[options.type] || TypeSuffix.None;
    const timeout = parseInt(options.timeout, 10) || 5000;

    const result = await generate(text, { style, boolPrefix, typeSuffix, timeout });

    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    // 彩色终端输出
    printResult(text, result);
  });


function printResult(input: string, result: GenerateResult): void {
  const c = color;

  console.log();
  console.log(`  ${c.dim('输入')}  ${input}`);
  console.log(`  ${c.dim('─────'.padEnd(36, '─'))}`);

  // 主结果
  console.log(`  ${c.bold(c.green('→'))}  ${c.bold(c.cyan(result.name))}`);
  console.log();

  // 所有风格变体
  for (const [styleName, value] of Object.entries(result.variants)) {
    const label = styleName.padEnd(12);
    const marker = value === result.name ? c.green('●') : c.dim('○');
    console.log(`    ${marker} ${c.dim(label)} ${value}`);
  }

  // 布尔标记
  if (result.isBoolean) {
    console.log();
    console.log(`    ${c.yellow('⚡')} ${c.dim('检测到布尔语义')}`);
  }

  // 在线翻译来源
  if (result.translated.length > 0) {
    console.log();
    for (const t of result.translated) {
      console.log(`    ${c.blue('🌐')} ${c.dim(`${t.word} → ${t.english} (${t.source})`)}`);
    }
  }

  // 未识别字符警告
  if (result.unknown.length > 0) {
    console.log();
    const unknownDisplay = [...new Set(result.unknown)].join(' ');
    console.log(`    ${c.red('⚠')}  ${c.dim(`未识别字符: ${unknownDisplay}`)}`);
  }

  console.log();
}

// ===== 极简 ANSI 颜色工具（零依赖）=====
const color = {
  bold: (s: string) => `\x1b[1m${s}\x1b[22m`,
  dim: (s: string) => `\x1b[2m${s}\x1b[22m`,
  red: (s: string) => `\x1b[31m${s}\x1b[39m`,
  green: (s: string) => `\x1b[32m${s}\x1b[39m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[39m`,
  blue: (s: string) => `\x1b[34m${s}\x1b[39m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[39m`,
};


program.parse();
