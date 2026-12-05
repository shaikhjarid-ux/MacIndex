/* Google Analytics 4 (optional). Off until GA_ID is filled in. One measurement ID is shared by every copy of the
   site (GitHub Pages and Cloudflare), so both show up together in one report; the 'Hostname' column tells them apart.
   Never runs on localhost, never when the visitor sends Do Not Track / Global Privacy Control, and ads personalisation is off. */
(function () {
  'use strict';
  var GA_ID = ''; /* paste your Measurement ID here, for example G-ABC123DEF4 */
  var host = location.hostname;
  var live = /(\.github\.io|\.workers\.dev|\.pages\.dev)$/i.test(host);
  var optOut = navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true;
  window.mxTrack = function () {};
  if (!/^G-[A-Z0-9]{6,}$/.test(GA_ID) || !live || optOut) return;
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', GA_ID, { allow_google_signals: false, allow_ad_personalization_signals: false, anonymize_ip: true });
  var s = document.createElement('script');
  s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_ID);
  document.head.appendChild(s);
  window.mxTrack = function (name, params) { try { gtag('event', name, params || {}); } catch (_) {} };
})();
