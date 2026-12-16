// Writes the content tables in docs/*.md from /content, between <!-- generated:NAME --> and <!-- /generated:NAME -->.
// The docs never hold a hand-typed copy of a content value. Run: bun run docs      (update)
//                                                               bun tools/docs.ts --check   (part of `bun run test`)
import fs from 'node:fs';
import path from 'node:path';
import { buildRegistry } from '../src/content/registry';
import { shippedPack } from '../src/content/shipped';
import { TOOL_STAT_KEYS } from '../src/content/schema';

const C = buildRegistry(shippedPack());
const root = path.resolve(import.meta.dir, '..');
const md = (head: string[], rows: (string | number | undefined)[][]) => `| ${head.join(' | ')} |\n| ${head.map(() => '---').join(' | ')} |\n` + rows.map(r => `| ${r.map(c => (c === undefined || c === '' ? '—' : String(c).replace(/\|/g, '\\|'))).join(' | ')} |`).join('\n');
const flag = (x: { provisional?: boolean; disabled?: boolean }) => [x.provisional ? 'provisional' : '', x.disabled ? 'disabled' : ''].filter(Boolean).join(', ');

const TABLES: Record<string, () => string> = {
  skills: () => md(['Category', 'Skill', 'Id', 'RS3 equivalent', 'Status'], C.categories.flatMap(c => C.skillList.filter(s => s.category === c.id).map(s => [c.name, s.name, `\`${s.id}\``, s.mirrors, s.status]))),
  'tool-units': () => md(['Attribute', 'Key', 'Unit', 'Range'], TOOL_STAT_KEYS.map(k => [k[0].toUpperCase() + k.slice(1).replace(/([A-Z])/g, ' $1'), `\`${k}\``, C.rules.toolStats[k].unit, `${C.rules.toolStats[k].min}–${C.rules.toolStats[k].max}`])),
  tools: () => md(['Tool', 'Id', 'Skill', 'Type', 'Tier', 'Level', ...TOOL_STAT_KEYS, 'Enhancement', 'Notes'], Object.values(C.tools).map(t => [C.items[t.id].name, `\`${t.id}\``, t.skill, t.type, t.tier, t.requiredLevel, ...TOOL_STAT_KEYS.map(k => t.stats[k]), t.enhancement, [t.starter ? 'starter' : '', flag(t)].filter(Boolean).join(', ')])),
  items: () => md(['Item', 'Id', 'Category', 'Tier', 'Value', 'Buyable', 'Sellable', 'Notes'], Object.values(C.items).map(i => [i.name, `\`${i.id}\``, i.category, i.tier, i.value, i.buyable ? 'yes' : 'no', i.sellable ? 'yes' : 'no', flag(i)])),
  recipes: () => md(['Recipe', 'Skill', 'Level', 'Inputs', 'Outputs', 'XP', 'Ticks', 'Notes'], Object.values(C.recipes).map(r => [`\`${r.id}\``, r.skill, r.level, r.inputs.map(i => `${i.qty} ${i.item}`).join(', '), r.outputs.map(o => `${o.qty} ${o.item}`).join(', '), r.xp, r.ticks, flag(r)])),
  resources: () => md(['Resource', 'Id', 'Skill', 'Level', 'Tool', 'Durability', 'Hardness', 'XP', 'Ticks', 'Drops', 'Notes'], Object.values(C.resources).map(r => [r.name, `\`${r.id}\``, r.skill, r.level, r.toolType, r.durability, r.hardness, r.xp, r.baseTicks, r.drops.map(d => `${d.qty} ${d.item}${d.chance !== undefined && d.chance < 1 ? ` (${d.chance})` : ''}`).join(', '), flag(r)])),
  'gathering-rules': () => md(['Rule', 'Default', 'Meaning'], [
    ['critMultiplier', C.rules.gathering.defaults.critMultiplier, 'progress multiplier on a critical action'],
    ['carryover', C.rules.gathering.defaults.carryover, 'none: excess lost · handling: excess × Handling % kept · full: all kept'],
    ['maxUnitsPerAction', C.rules.gathering.defaults.maxUnitsPerAction, 'most units one action can complete (Efficiency extras come on top)'],
    ['speedCapPct', C.rules.gathering.defaults.speedCapPct, 'Speed above this is ignored'],
    ['chanceCapPct', C.rules.gathering.defaults.chanceCapPct, 'ceiling for Crit Chance and Efficiency rolls'],
    ['efficiencyPaysXp', String(C.rules.gathering.defaults.efficiencyPaysXp), 'whether Efficiency extras pay XP'],
    ['bareHandsPower', C.rules.gathering.defaults.bareHandsPower, 'Power on resources that need no tool']]),
  shops: () => md(['Shop', 'Skill', 'Upgrades'], Object.values(C.shops).map(s => [s.name, s.skill, s.upgrades.length ? s.upgrades.map(u => u.name).join(', ') : 'catalog not designed yet'])),
  enhancements: () => md(['Enhancement', 'Skills', 'Applies to', 'Status'], Object.values(C.enhancements).map(e => [e.name, e.skills.join(', '), e.appliesTo.join(', '), e.status])),
};

const check = process.argv.includes('--check');
let stale = 0;
for (const f of fs.readdirSync(path.join(root, 'docs')).filter(f => f.endsWith('.md'))) {
  const p = path.join(root, 'docs', f), text = fs.readFileSync(p, 'utf8');
  const next = text.replace(/<!-- generated:([a-z-]+) -->[\s\S]*?<!-- \/generated:\1 -->/g, (_, name: string) => {
    if (!TABLES[name]) throw new Error(`${f}: unknown generated table "${name}"`);
    return `<!-- generated:${name} -->\n${TABLES[name]()}\n<!-- /generated:${name} -->`;
  });
  if (next !== text) { stale++; if (check) console.log(`  FAIL docs/${f} is out of date with /content (run: bun run docs)`); else fs.writeFileSync(p, next); }
}
console.log(check ? (stale ? `${stale} doc(s) out of date` : 'docs match the content') : `${stale} doc(s) updated`);
process.exit(check && stale ? 1 : 0);
