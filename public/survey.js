/* מונה התקדמות לשאלון ולדיווח החודשי + גלילה לשאלה הראשונה שלא סומנה */
(function () {
  var form = document.getElementById('surveyForm') || document.getElementById('checkinForm');
  if (!form) return;

  var counter = document.getElementById('answered');
  var questions = Array.prototype.slice.call(form.querySelectorAll('[data-question]'));

  function update() {
    var done = questions.filter(function (q) {
      return q.querySelector('input[type=radio]:checked');
    }).length;
    if (counter) counter.textContent = done;
  }

  form.addEventListener('change', function (e) {
    if (e.target.type === 'radio') {
      var q = e.target.closest('[data-question]');
      if (q) q.classList.remove('question-missing');
      update();
    }
  });

  form.addEventListener('submit', function (e) {
    var firstMissing = questions.find(function (q) {
      return !q.querySelector('input[type=radio]:checked');
    });
    if (firstMissing) {
      e.preventDefault();
      firstMissing.classList.add('question-missing');
      firstMissing.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  update();
  var missing = form.querySelector('.question-missing');
  if (missing) missing.scrollIntoView({ block: 'center' });
})();
