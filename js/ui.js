import { ITEMS, RECIPES } from './items.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor(game) {
    this.game = game;
    this.hud = $('hud');
    this.questTitle = $('quest-title');
    this.questObjective = $('quest-objective');
    this.prompt = $('interact-prompt');
    this.toasts = $('toasts');
    this.healthFill = $('health-fill');
    this.staminaFill = $('stamina-fill');
    this.inventoryPanel = $('inventory-panel');
    this.itemList = $('item-list');
    this.recipeList = $('recipe-list');
    this.damageVignette = $('damage-vignette');
    this.underwaterOverlay = $('underwater-overlay');

    $('btn-new').addEventListener('click', () => game.newGame());
    $('btn-continue').addEventListener('click', () => game.continueGame());
    $('btn-resume').addEventListener('click', () => game.resume());
    $('btn-quit').addEventListener('click', () => game.quitToMenu());
    $('btn-respawn').addEventListener('click', () => game.respawn());
    $('btn-keep-playing').addEventListener('click', () => game.keepPlaying());

    this.refreshContinueButton();
  }

  refreshContinueButton() {
    $('btn-continue').classList.toggle('hidden', !this.game.hasSave());
  }

  showScreen(name) {
    for (const id of ['main-menu', 'pause-menu', 'death-screen', 'victory-screen']) {
      $(id).classList.add('hidden');
    }
    if (name) $(name).classList.remove('hidden');
  }

  setHudVisible(visible) {
    this.hud.classList.toggle('hidden', !visible);
  }

  updateVitals(health, maxHealth, stamina, maxStamina) {
    this.healthFill.style.width = `${Math.max(0, (health / maxHealth) * 100)}%`;
    this.staminaFill.style.width = `${Math.max(0, (stamina / maxStamina) * 100)}%`;
  }

  updateQuest(quest, progress) {
    if (!quest) {
      this.questTitle.textContent = '';
      this.questObjective.textContent = '';
      return;
    }
    this.questTitle.textContent = quest.title;
    this.questObjective.textContent = `${quest.objective} (${progress}/${quest.target})`;
  }

  toast(message, cls = '') {
    const div = document.createElement('div');
    div.className = `toast ${cls}`;
    div.textContent = message;
    this.toasts.appendChild(div);
    setTimeout(() => div.remove(), 4000);
  }

  showPrompt(text) {
    this.prompt.textContent = text;
    this.prompt.classList.remove('hidden');
  }

  hidePrompt() {
    this.prompt.classList.add('hidden');
  }

  damageFlash() {
    this.damageVignette.classList.remove('hidden');
    this.damageVignette.style.animation = 'none';
    void this.damageVignette.offsetWidth;
    this.damageVignette.style.animation = '';
    clearTimeout(this._vignetteTimer);
    this._vignetteTimer = setTimeout(() => this.damageVignette.classList.add('hidden'), 500);
  }

  setUnderwater(active) {
    this.underwaterOverlay.classList.toggle('hidden', !active);
  }

  showInventory(visible) {
    this.inventoryPanel.classList.toggle('hidden', !visible);
  }

  renderInventory() {
    const inv = this.game.inventory;
    this.itemList.innerHTML = '';
    const entries = Object.entries(inv.items).filter(([, n]) => n > 0);
    if (entries.length === 0) {
      this.itemList.innerHTML = '<li><span>Leer – sammle Holz, Steine und Heilkräuter.</span></li>';
    }
    for (const [id, n] of entries) {
      const item = ITEMS[id];
      if (!item) continue;
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = item.name;
      const right = document.createElement('span');
      const count = document.createElement('span');
      count.className = 'count';
      count.textContent = `×${n} `;
      right.appendChild(count);
      if (item.usable) {
        const btn = document.createElement('button');
        btn.textContent = 'Benutzen';
        btn.addEventListener('click', () => this.game.useItem(id));
        right.appendChild(btn);
      }
      li.appendChild(name);
      li.appendChild(right);
      this.itemList.appendChild(li);
    }

    this.recipeList.innerHTML = '';
    for (const recipe of RECIPES) {
      const li = document.createElement('li');
      const done = recipe.unique && inv.upgrades[recipe.unique] > 0;
      const can = inv.canCraft(recipe);
      li.className = done ? 'locked' : can ? 'craftable' : '';
      const info = document.createElement('span');
      const cost = Object.entries(recipe.cost).map(([id, n]) => `${ITEMS[id].name} ×${n}`).join(', ');
      info.textContent = `${recipe.name} (${cost})`;
      li.appendChild(info);
      if (done) {
        const span = document.createElement('span');
        span.className = 'count';
        span.textContent = 'Erledigt';
        li.appendChild(span);
      } else {
        const btn = document.createElement('button');
        btn.textContent = 'Herstellen';
        btn.disabled = !can;
        btn.addEventListener('click', () => this.game.craft(recipe.id));
        li.appendChild(btn);
      }
      this.recipeList.appendChild(li);
    }
  }
}
