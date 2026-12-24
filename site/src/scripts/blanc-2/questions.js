(() => {
  const questions = [...document.querySelectorAll('#faq-list details')];
  const all = document.querySelector('#allAnswers');
  const opened = () => questions.every((d) => d.open);
  function sync() {
    all.textContent = opened() ? 'Collapse all' : 'Expand all';
  }
  // Keep the list compact, but open the answer linked from another page.
  function openLinkedAnswer() {
    const answer = document.getElementById(location.hash.slice(1));
    if (questions.includes(answer)) answer.open = true;
  }
  window.addEventListener('hashchange', openLinkedAnswer);
  openLinkedAnswer();
  all.hidden = false;
  all.addEventListener('click', () => {
    const next = !opened();
    for (const question of questions) question.open = next;
    sync();
  });
  for (const question of questions) question.addEventListener('toggle', sync);
  sync();
})();
