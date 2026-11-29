/* ═══════════════════════════════════════════════════════════════
   Aawaaz-e-Ration Landing Page Scripts
   B7: scroll reveals with IntersectionObserver
   B11: tagline word-by-word reveal on scroll
   B7: mobile menu toggle with animated icon
   ═══════════════════════════════════════════════════════════════ */

(() => {
  'use strict';
  const sampleButton = document.getElementById('speak-sample');
  if (sampleButton && 'speechSynthesis' in window) {
    sampleButton.addEventListener('click', () => {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance('नमस्ते, आपके परिवार के लिए इस महीने पंद्रह किलो चावल, दस किलो गेहूं और दो किलो चीनी उपलब्ध है।');
      utterance.lang = 'hi-IN';
      window.speechSynthesis.speak(utterance);
    });
  }
})();
