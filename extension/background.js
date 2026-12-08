function isLinkedInJobCardLink(value) {
  try {
    const url = new URL(value);
    return (
      (url.hostname === "linkedin.com" || url.hostname.endsWith(".linkedin.com")) &&
      decodeURIComponent(url.href).includes("jobcard_body")
    );
  } catch (error) {
    return false;
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== "OPEN_LINKEDIN_JOB_LINKS") {
    return false;
  }

  const links = Array.isArray(message.links)
    ? [...new Set(message.links.filter(isLinkedInJobCardLink))]
    : [];
  Promise.all(
    links.map((url) => chrome.tabs.create({url, active: false})),
  ).then(
    () => sendResponse({opened: links.length}),
    (error) => sendResponse({error: error.message}),
  );
  return true;
});
