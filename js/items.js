export const ITEMS = {
  wood: { name: 'Holz' },
  stone: { name: 'Stein' },
  herb: { name: 'Heilkraut' },
  pelt: { name: 'Wolfspelz' },
  meat: { name: 'Wildbret', usable: true, heal: 20 },
  potion: { name: 'Heiltrank', usable: true, heal: 50 },
};

export const RECIPES = [
  {
    id: 'potion',
    name: 'Heiltrank brauen',
    desc: 'Heilt 50 Lebenspunkte. Schnellzugriff: F',
    cost: { herb: 2 },
    gives: { potion: 1 },
  },
  {
    id: 'blade',
    name: 'Klinge verbessern',
    desc: 'Permanenter +10 Schaden',
    cost: { stone: 3, wood: 2 },
    unique: 'blade',
  },
];

export class Inventory {
  constructor() {
    this.items = {};
    this.upgrades = { blade: 0 };
  }

  count(id) {
    return this.items[id] || 0;
  }

  add(id, n = 1) {
    this.items[id] = this.count(id) + n;
  }

  remove(id, n = 1) {
    if (this.count(id) < n) return false;
    this.items[id] -= n;
    return true;
  }

  canCraft(recipe) {
    if (recipe.unique && this.upgrades[recipe.unique] > 0) return false;
    return Object.entries(recipe.cost).every(([id, n]) => this.count(id) >= n);
  }

  craft(recipe) {
    if (!this.canCraft(recipe)) return { ok: false, message: 'Fehlende Materialien' };
    for (const [id, n] of Object.entries(recipe.cost)) this.remove(id, n);
    if (recipe.gives) {
      for (const [id, n] of Object.entries(recipe.gives)) this.add(id, n);
    }
    if (recipe.unique) this.upgrades[recipe.unique] = 1;
    return { ok: true, message: recipe.name + ' erfolgreich' };
  }

  use(id) {
    const item = ITEMS[id];
    if (!item || !item.usable || this.count(id) <= 0) return null;
    this.remove(id, 1);
    return item.heal || 0;
  }

  serialize() {
    return { items: this.items, upgrades: this.upgrades };
  }

  load(data) {
    this.items = { ...(data.items || {}) };
    this.upgrades = { blade: 0, ...(data.upgrades || {}) };
  }
}
