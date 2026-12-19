function clickLoginControl() {
  const loginLabel = /^(?:log\s*in|sign\s*in|iniciar sesi[oó]n)$/i;
  const controls = document.querySelectorAll(
    'button, a[href], input[type="submit"], input[type="button"], [role="button"], [role="link"]',
  );

  for (const control of controls) {
    if (
      control.matches(":disabled") ||
      control.form?.querySelector('input[type="password"]') ||
      control.closest('[inert], [aria-disabled="true"], [aria-hidden="true"]') ||
      !control.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})
    ) {
      continue;
    }

    const label =
      control.getAttribute("aria-label")?.trim() ||
      (control instanceof HTMLInputElement ? control.value : control.innerText) ||
      control.getAttribute("title") ||
      "";

    if (loginLabel.test(label.trim())) {
      control.click();
      return true;
    }
  }
  return false;
}

if (!clickLoginControl()) {
  const observer = new MutationObserver(() => {
    if (clickLoginControl()) {
      observer.disconnect();
      window.clearTimeout(timeout);
    }
  });
  const timeout = window.setTimeout(() => observer.disconnect(), 5000);
  observer.observe(document.documentElement, {childList: true, subtree: true});
}
