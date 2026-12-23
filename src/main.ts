import './kit/game/game.css';
import './ui/style.css';
import { App } from './app';

const root = document.getElementById('app')!;
try {
  const app = new App(root);
  // handy in the console and in tests
  (window as unknown as { dots: App }).dots = app;
  void app.boot();
} catch (e) {
  // the only thing that fails here is a browser that cannot count on the graphics card
  console.error(e);
  const card = root.querySelector('.boot')!;
  card.className = 'boot is-sorry';
  card.innerHTML = '<b>Tady to nepůjde</b><p>Tečky počítá i kreslí grafická karta a tenhle prohlížeč ji k tomu nepustí. Zkus novější, nebo v něm zapni grafickou akceleraci.</p>';
}
