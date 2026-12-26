// js/intro.js: the beach gains color in three scenes while each line is typed.
// A plain script right after the header, so it starts before the finished state is painted.
(() => {
  const shore = document.querySelector('.shore');
  const typed = document.getElementById('js-typed');
  const rest = document.getElementById('js-rest');
  if (!shore || !typed || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const lines = ["Children's book drawing", "Children's book painting", typed.textContent];
  const TYPE_MS = 32; // per letter
  const HOLD_MS = 900; // pause on a finished line

  // The untyped part stays in place, invisible, so the line never jumps while typing.
  const show = (line, count) => {
    typed.textContent = line.slice(0, count);
    rest.textContent = line.slice(count);
  };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  shore.dataset.scene = '1';
  show(lines[0], 0);

  async function play() {
    // Start only when the three photos are ready, but never wait long for them.
    const photos = [...shore.querySelectorAll('img')].map(img => img.decode().catch(() => {}));
    await Promise.race([Promise.all(photos), wait(2500)]);
    for (const [i, line] of lines.entries()) {
      shore.dataset.scene = String(i + 1);
      for (let count = 0; count <= line.length; count++) {
        show(line, count);
        await wait(TYPE_MS);
      }
      if (i < lines.length - 1) await wait(HOLD_MS);
    }
    shore.classList.add('done');
  }
  play();
})();
