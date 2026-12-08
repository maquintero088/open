function isAllowedApplicationUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") {
      return false;
    }

    const isLinkedInSafetyRedirect =
      (url.hostname === "linkedin.com" ||
        url.hostname.endsWith(".linkedin.com")) &&
      url.pathname.startsWith("/safety/go");
    const isExternalApplicationSite =
      url.hostname !== "linkedin.com" &&
      !url.hostname.endsWith(".linkedin.com");

    return isLinkedInSafetyRedirect || isExternalApplicationSite;
  } catch {
    return false;
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== "OPEN_EXTERNAL_APPLICATION_URL") {
    return false;
  }

  if (!isAllowedApplicationUrl(message.url)) {
    sendResponse({error: "Rejected an invalid or unsupported application URL."});
    return false;
  }

  chrome.tabs.create({url: message.url, active: true}).then(
    (tab) => sendResponse({opened: Boolean(tab.id)}),
    (error) => sendResponse({error: error.message}),
  );
  return true;
});
