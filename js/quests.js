export const QUESTS = [
  {
    id: 'wood',
    title: 'Ein Dach über dem Kopf',
    objective: 'Sammle 5 Holz im Wald (E am Baumstamm)',
    target: 5,
    event: 'wood',
    reward: { herb: 3 },
    rewardText: '3 Heilkraut',
  },
  {
    id: 'wolves',
    title: 'Raue Pfoten',
    objective: 'Besiege 3 Wölfe',
    target: 3,
    event: 'wolf_kill',
    reward: { potion: 2 },
    rewardText: '2 Heiltränke',
  },
  {
    id: 'artifact',
    title: 'Das vergessene Artefakt',
    objective: 'Steige zum Gipfel des Nordwestbergs und finde das Artefakt',
    target: 1,
    event: 'artifact',
    reward: {},
    rewardText: '',
  },
];

export class QuestManager {
  constructor(game) {
    this.game = game;
    this.stage = 0;
    this.progress = 0;
  }

  current() {
    return QUESTS[this.stage] || null;
  }

  notify(event, amount = 1) {
    const quest = this.current();
    if (!quest || quest.event !== event) return;
    this.progress = Math.min(quest.target, this.progress + amount);
    this.game.ui.updateQuest(quest, this.progress);
    if (this.progress >= quest.target) this.complete(quest);
  }

  complete(quest) {
    for (const [id, n] of Object.entries(quest.reward || {})) this.game.inventory.add(id, n);
    this.game.ui.toast(`Quest abgeschlossen: ${quest.title}`, 'quest');
    if (quest.rewardText) this.game.ui.toast(`Belohnung: ${quest.rewardText}`, 'quest');
    this.stage += 1;
    this.progress = 0;
    const next = this.current();
    if (next) {
      this.game.ui.updateQuest(next, 0);
      this.game.ui.toast(`Neue Quest: ${next.title}`, 'quest');
    }
    if (quest.event === 'artifact') this.game.onVictory();
  }

  serialize() {
    return { stage: this.stage, progress: this.progress };
  }

  load(data) {
    this.stage = data.stage || 0;
    this.progress = data.progress || 0;
    const quest = this.current();
    if (quest) this.game.ui.updateQuest(quest, this.progress);
  }
}
