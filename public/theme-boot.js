(function () {
  try {
    var raw = window.localStorage.getItem('nightline_vesper_city_save_v1');
    var theme = 'light';
    if (raw) {
      var parsed = JSON.parse(raw);
      var weather = parsed && parsed.settings && parsed.settings.weather;
      if (weather === 'clear-night' || weather === 'light-rain' || weather === 'heavy-rain') {
        theme = 'dark';
      }
    }
    document.documentElement.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#050811' : '#dce6f2');
    }
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
