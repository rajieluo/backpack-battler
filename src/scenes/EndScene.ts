import Phaser from 'phaser';
import { WINS_TO_WIN, saveRun } from '../game/run';
import { session } from '../game/session';
import { C, W, button, hex, text } from '../ui/theme';
import { sfx } from '../audio/sfx';

export class EndScene extends Phaser.Scene {
  constructor() {
    super('end');
  }

  create() {
    this.cameras.main.setBackgroundColor(C.bg);
    const run = session.run!;
    const won = run.wins >= WINS_TO_WIN;
    saveRun(null);
    sfx.play(won ? 'runWon' : 'runLost');
    text(this, W / 2, 200, won ? '🏆' : '💀', 120).setOrigin(0.5);
    text(this, W / 2, 340, won ? 'Run complete!' : 'Run over', 56, won ? hex(C.gold) : '#f3efe0', { fontStyle: 'bold' }).setOrigin(0.5);
    text(this, W / 2, 410, `${run.wins} ${run.wins === 1 ? 'win' : 'wins'} · ${run.history.length - run.wins} ${run.history.length - run.wins === 1 ? 'loss' : 'losses'}`, 30, '#e7e2f7').setOrigin(0.5);

    const g = this.add.graphics();
    g.fillStyle(C.panel, 1).fillRoundedRect(60, 470, W - 120, 460, 20);
    run.history.forEach((h, i) => {
      const col = i < 8 ? 0 : 1;
      const row = i % 8;
      text(this, 100 + col * 300, 500 + row * 52, `R${h.round}  ${h.won ? '✅' : '❌'}  ${h.ghost ? '👻' : '🤖'} ${h.enemy}`, 22, h.won ? '#bbf7d0' : '#fecaca');
    });
    button(this, W / 2, 1040, 440, 90, 'Back to menu', () => {
      session.run = null;
      this.scene.start('menu');
    }, { size: 30, fill: 0x166534 });
  }
}
