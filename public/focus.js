/* בחירת משימות: הגבלה למספר הנדרש + סימון חזותי */
(function () {
  var form = document.getElementById('focusForm');
  if (!form) return;

  var max = parseInt(form.dataset.max, 10) || 3;
  var counter = document.getElementById('pickCount');
  var submit = document.getElementById('focusSubmit');
  var boxes = Array.prototype.slice.call(form.querySelectorAll('input[name=focus]'));

  function checked() {
    return boxes.filter(function (b) { return b.checked; });
  }

  function sync() {
    var n = checked().length;
    if (counter) counter.textContent = n;
    if (submit) submit.disabled = n !== max;

    boxes.forEach(function (b) {
      var label = b.closest('.pick');
      if (!label) return;
      label.classList.toggle('picked', b.checked);
      var blocked = !b.checked && n >= max;
      b.disabled = blocked;
      label.classList.toggle('disabled', blocked);
    });
  }

  form.addEventListener('change', function (e) {
    if (e.target.name === 'focus') sync();
  });

  // פותח קטגוריה שיש בה בחירה קיימת (למשל אחרי שגיאת ולידציה)
  boxes.forEach(function (b) {
    if (b.checked) {
      var details = b.closest('details');
      if (details) details.open = true;
    }
  });

  sync();
})();
