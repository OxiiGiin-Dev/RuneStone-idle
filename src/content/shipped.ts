/* The content shipped with the build: the JSON files in /content, bundled as they are. */
import skills from '../../content/skills.json';
import items from '../../content/items.json';
import tools from '../../content/tools.json';
import resources from '../../content/resources.json';
import recipes from '../../content/recipes.json';
import monsters from '../../content/monsters.json';
import buffs from '../../content/buffs.json';
import shops from '../../content/shops.json';
import enhancements from '../../content/enhancements.json';
import rules from '../../content/rules.json';
import type { ContentPack } from './schema';

/** A fresh deep copy each call, so nothing can change the shipped data in place. */
export const shippedPack = (): ContentPack => structuredClone({ skills, items, tools, resources, recipes, monsters, buffs, shops, enhancements, rules }) as unknown as ContentPack;
