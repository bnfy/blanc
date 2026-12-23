(() => {
  const questions = [...document.querySelectorAll('#faq-list details')];
  const all = document.querySelector('#allAnswers');
  const opened = () => questions.every((d) => d.open);
  function sync() {
    all.textContent = opened() ? 'Collapse all' : 'Expand all';
  }
  all.hidden = false;
  all.addEventListener('click', () => {
    const next = !opened();
    for (const question of questions) question.open = next;
    sync();
  });
  for (const question of questions) question.addEventListener('toggle', sync);
  sync();
})();
