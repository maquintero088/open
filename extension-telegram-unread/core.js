(() => {
  const CHAT_ROW_SELECTOR = ".chatlist-chat";
  const UNREAD_BADGE_SELECTOR = ".badge, [data-unread-count], [aria-label]";

  function getClassNames(element) {
    return Array.from(element?.classList ?? []);
  }

  function hasUnreadClass(element) {
    return getClassNames(element).some((name) =>
      /(?:^|[-_])unread(?:$|[-_])/i.test(name),
    );
  }

  function getUnreadCount(value) {
    const match = String(value ?? "").trim().match(/^(\d+)(?:\+)?$/);
    return match ? Number.parseInt(match[1], 10) : 0;
  }

  function labelIndicatesUnread(value) {
    const label = String(value ?? "").trim();
    if (!/\bunread\b/i.test(label) || /\b(?:no|0)\s+unread\b/i.test(label)) {
      return false;
    }

    const count = label.match(/\b(\d+)\+?\s+unread\b/i);
    return !count || Number.parseInt(count[1], 10) > 0;
  }

  function isUnreadRow(row) {
    if (hasUnreadClass(row)) {
      return true;
    }

    if (
      labelIndicatesUnread(row.getAttribute?.("aria-label")) ||
      labelIndicatesUnread(row.getAttribute?.("title"))
    ) {
      return true;
    }

    return Array.from(row.querySelectorAll?.(UNREAD_BADGE_SELECTOR) ?? []).some(
      (badge) => {
        const countAttribute = badge.getAttribute?.("data-unread-count");
        if (countAttribute !== null && countAttribute !== undefined) {
          return getUnreadCount(countAttribute) > 0;
        }

        if (hasUnreadClass(badge)) {
          return true;
        }

        const label = badge.getAttribute?.("aria-label") ?? badge.getAttribute?.("title");
        if (labelIndicatesUnread(label)) {
          return true;
        }

        return (
          getClassNames(badge).some((name) => /(?:^|[-_])badge(?:$|[-_])/i.test(name)) &&
          getUnreadCount(badge.textContent ?? badge.innerText) > 0
        );
      },
    );
  }

  function getUnreadMessageCount(row) {
    const badges = Array.from(row?.querySelectorAll?.(UNREAD_BADGE_SELECTOR) ?? []);
    for (const badge of badges) {
      const countAttribute = badge.getAttribute?.("data-unread-count");
      const attributeCount = getUnreadCount(countAttribute);
      if (attributeCount > 0) {
        return attributeCount;
      }

      const label = badge.getAttribute?.("aria-label") ?? badge.getAttribute?.("title");
      const labelCount = String(label ?? "").match(/\b(\d+)\+?\s+unread(?:\s+messages?)?\b/i) ??
        String(label ?? "").match(/\bunread(?:\s+messages?)?[:\s]+(\d+)\+?\b/i);
      if (labelCount) {
        return Number.parseInt(labelCount[1], 10);
      }

      const isBadge = getClassNames(badge).some((name) => /(?:^|[-_])badge(?:$|[-_])/i.test(name));
      if (isBadge || hasUnreadClass(badge)) {
        const textCount = getUnreadCount(badge.textContent ?? badge.innerText);
        if (textCount > 0) {
          return textCount;
        }
      }
    }

    const rowLabel = row?.getAttribute?.("aria-label") ?? row?.getAttribute?.("title");
    const rowCount = String(rowLabel ?? "").match(/\b(\d+)\+?\s+unread(?:\s+messages?)?\b/i) ??
      String(rowLabel ?? "").match(/\bunread(?:\s+messages?)?[:\s]+(\d+)\+?\b/i);
    return rowCount ? Number.parseInt(rowCount[1], 10) : null;
  }

  function findChatRows(root) {
    return Array.from(root?.querySelectorAll?.(CHAT_ROW_SELECTOR) ?? []);
  }

  function findUnreadRows(root) {
    return findChatRows(root).filter(isUnreadRow);
  }

  function getChatClickPoint(row) {
    if (!row || row.isConnected === false || !isVisible(row)) {
      return null;
    }

    const document = row.ownerDocument;
    const view = document?.defaultView;
    const rect = row.getBoundingClientRect?.();
    const viewportWidth = view?.innerWidth ?? document?.documentElement?.clientWidth ?? 0;
    const viewportHeight = view?.innerHeight ?? document?.documentElement?.clientHeight ?? 0;
    if (!document?.elementFromPoint || !rect || !viewportWidth || !viewportHeight) {
      return null;
    }

    const width = rect.width ?? rect.right - rect.left;
    const height = rect.height ?? rect.bottom - rect.top;
    if (width <= 0 || height <= 0 || rect.right <= 0 || rect.bottom <= 0 ||
        rect.left >= viewportWidth || rect.top >= viewportHeight) {
      return null;
    }

    const xOffsets = [...new Set([
      Math.min(width * 0.2, 24),
      Math.min(width * 0.35, 44),
      width / 2,
    ])];
    const yOffsets = [...new Set([height / 2, height * 0.35, height * 0.65])];

    for (const xOffset of xOffsets) {
      for (const yOffset of yOffsets) {
        const x = rect.left + xOffset;
        const y = rect.top + yOffset;
        if (x < 0 || y < 0 || x >= viewportWidth || y >= viewportHeight) {
          continue;
        }

        const target = document.elementFromPoint(x, y);
        const control = target?.closest?.(
          "button, input, select, textarea, [role='button'], [contenteditable='true']",
        );
        if (row.contains?.(target) && (!control || control === row)) {
          return {x, y};
        }
      }
    }

    return null;
  }

  function isVisible(element) {
    if (typeof element?.checkVisibility === "function") {
      try {
        return element.checkVisibility({checkOpacity: true, checkVisibilityCSS: true});
      } catch {
        return false;
      }
    }
    return element?.getClientRects ? element.getClientRects().length > 0 : true;
  }

  function findChatListScroller(root) {
    if (!root) {
      return null;
    }

    const candidates = [
      ...(root.matches?.(".scrollable-y") ? [root] : []),
      ...Array.from(root.querySelectorAll?.(".scrollable-y") ?? []),
    ].filter((element) =>
      isVisible(element) &&
      element.querySelector?.(".chatlist") &&
      findChatRows(element).length > 0,
    );

    return (
      candidates.find((element) => element.getAttribute?.("data-filter-id") !== null) ??
      candidates[0] ??
      null
    );
  }

  function getChatKey(row) {
    const href = row.getAttribute?.("href");
    if (href) {
      return `href:${href}`;
    }

    const peerId =
      row.dataset?.peerId ??
      row.getAttribute?.("data-peer-id") ??
      row.getAttribute?.("data-dialog-id") ??
      row.getAttribute?.("data-chat-id");
    if (peerId) {
      return `peer:${peerId}`;
    }

    const label = row.getAttribute?.("aria-label") ?? row.innerText ?? row.textContent;
    return String(label ?? "").trim() ? `label:${String(label).trim()}` : null;
  }

  function getChatLabel(row) {
    return String(
      row.getAttribute?.("aria-label") ?? row.innerText ?? row.textContent ?? "",
    )
      .replace(/\s+/g, " ")
      .trim();
  }

  function isScrollable(element) {
    const classNames = getClassNames(element);
    const scrollableAttribute = element.getAttribute?.("data-scrollable");
    if (
      classNames.includes("scrollable-y") ||
      (scrollableAttribute !== null && scrollableAttribute !== undefined)
    ) {
      return true;
    }

    const view = element.ownerDocument?.defaultView;
    const getStyle = view?.getComputedStyle ?? globalThis.getComputedStyle;
    if (typeof getStyle !== "function") {
      return false;
    }

    try {
      const overflowY = getStyle.call(view ?? globalThis, element).overflowY;
      return overflowY === "auto" || overflowY === "scroll";
    } catch {
      return false;
    }
  }

  function findScrollableElement(root) {
    if (!root) {
      return null;
    }

    const candidates = [
      ...(isScrollable(root) ? [root] : []),
      ...Array.from(
        root.querySelectorAll?.(
          ".scrollable.scrollable-y, .scrollable-y, [data-scrollable]",
        ) ?? [],
      ),
      ...Array.from(root.querySelectorAll?.("*") ?? []),
      root,
    ];
    return candidates.find(isScrollable) ?? null;
  }

  function findMessageHistoryScroller(root) {
    if (!root) {
      return null;
    }

    const bubbles = root.matches?.(".bubbles") ? root : root.querySelector?.(".bubbles");
    if (!bubbles) {
      return null;
    }

    let ancestor = bubbles;
    while (ancestor) {
      if (ancestor === root && ancestor !== bubbles) {
        break;
      }
      if (isScrollable(ancestor)) {
        return ancestor;
      }
      if (ancestor === root) {
        break;
      }
      ancestor = ancestor.parentElement;
    }

    return Array.from(
      bubbles.querySelectorAll?.(".scrollable.scrollable-y, .scrollable-y, [data-scrollable]") ?? [],
    ).find(isScrollable) ?? null;
  }

  function dispatchScroll(element) {
    const EventConstructor = element.ownerDocument?.defaultView?.Event ?? globalThis.Event;
    if (typeof EventConstructor === "function" && element.dispatchEvent) {
      element.dispatchEvent(new EventConstructor("scroll", {bubbles: true}));
    }
  }

  function setScrollTop(element, top) {
    if (typeof element.scrollTo === "function") {
      try {
        element.scrollTo({top, behavior: "instant"});
      } catch {
        element.scrollTop = top;
      }
    } else {
      element.scrollTop = top;
    }
    dispatchScroll(element);
  }

  function resetListScroll(root) {
    const scroller = findScrollableElement(root);
    if (!scroller) {
      return false;
    }
    if (scroller.scrollTop !== 0) {
      setScrollTop(scroller, 0);
    }
    return true;
  }

  function scrollListStep(root) {
    const scroller = findScrollableElement(root);
    if (!scroller) {
      return {found: false, atEnd: true, moved: false};
    }

    const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const currentTop = scroller.scrollTop;
    if (currentTop >= maxTop - 1) {
      return {found: true, atEnd: true, moved: false};
    }

    const step = Math.max(1, Math.floor(scroller.clientHeight * 0.5));
    const nextTop = Math.min(maxTop, currentTop + step);
    setScrollTop(scroller, nextTop);
    return {found: true, atEnd: nextTop >= maxTop - 1, moved: nextTop !== currentTop};
  }

  function scrollToBottom(root) {
    const scroller = findScrollableElement(root);
    if (!scroller) {
      return false;
    }

    const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    setScrollTop(scroller, maxTop);
    return true;
  }

  function scrollMessageHistoryToBottom(root) {
    const scroller = findMessageHistoryScroller(root);
    if (!scroller) {
      return false;
    }

    const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    setScrollTop(scroller, maxTop);
    return true;
  }

  function isChatSelected(row, key, currentHash) {
    if (!row || getChatKey(row) !== key) {
      return false;
    }

    if (
      row.classList?.contains("active") ||
      row.getAttribute?.("aria-current") === "page"
    ) {
      return true;
    }

    const href = row.getAttribute?.("href");
    return Boolean(href?.startsWith("#") && String(currentHash ?? "") === href);
  }

  function createAbortError() {
    const error = new Error("Operation stopped");
    error.name = "AbortError";
    return error;
  }

  function throwIfAborted(signal) {
    if (signal?.aborted) {
      throw createAbortError();
    }
  }

  function delay(milliseconds, signal) {
    throwIfAborted(signal);
    return new Promise((resolve, reject) => {
      const finish = (callback, value) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        callback(value);
      };
      const timer = setTimeout(() => finish(resolve), milliseconds);
      const onAbort = () => finish(reject, createAbortError());
      signal?.addEventListener("abort", onAbort, {once: true});
      if (signal?.aborted) {
        onAbort();
      }
    });
  }

  function waitFor(predicate, {timeoutMs = 10000, intervalMs = 200, signal} = {}) {
    throwIfAborted(signal);
    return new Promise((resolve, reject) => {
      const startedAt = Date.now();
      let interval;
      let settled = false;

      const finish = (callback, value) => {
        if (settled) {
          return;
        }
        settled = true;
        clearInterval(interval);
        signal?.removeEventListener("abort", onAbort);
        callback(value);
      };
      const onAbort = () => finish(reject, createAbortError());
      const check = () => {
        if (signal?.aborted) {
          onAbort();
          return;
        }

        try {
          if (predicate()) {
            finish(resolve, true);
            return;
          }
        } catch (error) {
          finish(reject, error);
          return;
        }

        if (Date.now() - startedAt >= timeoutMs) {
          finish(resolve, false);
        }
      };

      signal?.addEventListener("abort", onAbort, {once: true});
      check();
      if (!settled) {
        interval = setInterval(check, intervalMs);
      }
    });
  }

  function getListSnapshot(getRows) {
    return Array.from(getRows?.() ?? [], (row) => ({
      row,
      key: getChatKey(row),
      unread: isUnreadRow(row),
    }));
  }

  function sameListSnapshot(first, second) {
    return first.length === second.length && first.every((entry, index) => {
      const next = second[index];
      const sameRow = entry.key && next.key
        ? entry.key === next.key
        : entry.row === next.row;
      return sameRow && entry.unread === next.unread;
    });
  }

  async function waitForListSettled(getRows, {
    minimumWaitMs = 1000,
    quietMs = 300,
    pollIntervalMs = 100,
    timeoutMs = 10000,
    signal,
  } = {}) {
    const startedAt = Date.now();
    const minimumWait = Math.max(0, minimumWaitMs);
    const maximumWait = Math.max(0, timeoutMs);
    const timeoutError = new Error(
      "Telegram's chat list kept changing and did not settle. Stop the scan and retry once the list finishes loading.",
    );

    if (minimumWait > maximumWait) {
      await delay(maximumWait, signal);
      throw timeoutError;
    }
    if (minimumWait > 0) {
      await delay(minimumWait, signal);
    }

    let snapshot = getListSnapshot(getRows);
    let stableSince = Date.now();
    while (true) {
      throwIfAborted(signal);
      const now = Date.now();
      const quietFor = now - stableSince;
      const elapsed = now - startedAt;
      if (quietFor >= quietMs) {
        return true;
      }
      if (elapsed >= maximumWait) {
        throw timeoutError;
      }

      const nextWait = Math.max(1, Math.min(
        pollIntervalMs,
        quietMs - quietFor,
        maximumWait - elapsed,
      ));
      await delay(nextWait, signal);
      const nextSnapshot = getListSnapshot(getRows);
      const checkedAt = Date.now();
      if (!sameListSnapshot(snapshot, nextSnapshot)) {
        snapshot = nextSnapshot;
        stableSince = checkedAt;
      }
    }
  }

  async function scanUnreadChats(adapter, options = {}) {
    const signal = options.signal;
    const timeoutMs = options.timeoutMs ?? 12000;
    const listWaitMs = options.listWaitMs ?? 1000;
    const listQuietMs = options.listQuietMs ?? 300;
    const listPollMs = options.listPollMs ?? 100;
    const listSettleTimeoutMs = options.listSettleTimeoutMs ?? 10000;
    const messageLoadDelayMs = options.messageLoadDelayMs ?? 1000;
    const messageScrollAttemptsPerChunk = Math.max(1, Math.floor(options.maxMessageScrollAttempts ?? 20));
    const unreadMessagesPerScrollChunk = Math.max(1, Math.floor(options.unreadMessagesPerScrollChunk ?? 100));
    const maxPages = options.maxPages ?? 1000;
    const processed = new Set();
    const discovered = new Map();
    const knownRows = new Set();
    let visited = 0;
    let failed = 0;
    let pages = 0;
    let stableEndPasses = 0;
    let complete = false;

    const report = (progress) => options.onProgress?.(progress);
    const waitForListUpdate = () => adapter.waitForListUpdate
      ? adapter.waitForListUpdate({
        signal,
        minimumWaitMs: listWaitMs,
        quietMs: listQuietMs,
        pollIntervalMs: listPollMs,
        timeoutMs: listSettleTimeoutMs,
      })
      : waitForListSettled(() => adapter.getRows(), {
        signal,
        minimumWaitMs: listWaitMs,
        quietMs: listQuietMs,
        pollIntervalMs: listPollMs,
        timeoutMs: listSettleTimeoutMs,
      });
    const markFailure = (key, reason) => {
      failed += 1;
      report({phase: "chat-failed", key, reason, attempted: processed.size, total: discovered.size, visited, failed});
    };
    const findLiveChat = (key) => {
      const currentRow = adapter.findChat?.(key);
      const rows = Array.from(adapter.getRows?.() ?? []);
      return [currentRow, ...rows].find((row) =>
        row &&
        getChatKey(row) === key &&
        adapter.canOpenChat?.(row) !== false,
      ) ?? null;
    };
    const collectRows = (rows) => {
      let newlyLoadedRows = false;
      let newlyDiscoveredUnread = false;
      for (const row of rows) {
        throwIfAborted(signal);
        const key = getChatKey(row);
        if (!key) {
          continue;
        }
        if (!knownRows.has(key)) {
          newlyLoadedRows = true;
        }
        knownRows.add(key);
        if (isUnreadRow(row) && !discovered.has(key)) {
          discovered.set(key, {
            key,
            label: adapter.getChatLabel?.(row) ?? getChatLabel(row),
          });
          newlyDiscoveredUnread = true;
        }
      }
      return {newlyLoadedRows, newlyDiscoveredUnread};
    };
    const processChat = async ({key, label}) => {
      processed.add(key);
      let currentRow;
      try {
        currentRow = findLiveChat(key);
      } catch (error) {
        markFailure(key);
        return;
      }
      report({
        phase: "chat-start",
        key,
        label: currentRow ? adapter.getChatLabel?.(currentRow) ?? getChatLabel(currentRow) : label,
        attempted: processed.size,
        total: discovered.size,
        visited,
        failed,
      });

      try {
        if (!currentRow) {
          markFailure(key);
          return;
        }
        const initialUnreadMessageCount = adapter.getUnreadMessageCount
          ? await adapter.getUnreadMessageCount(key)
          : null;
        throwIfAborted(signal);
        const opened = await adapter.openChat(currentRow, {signal, timeoutMs});
        throwIfAborted(signal);
        if (opened === false) {
          markFailure(key);
          return;
        }
        const ready = await adapter.waitForChatReady(currentRow, {signal, timeoutMs});
        throwIfAborted(signal);
        if (!ready) {
          markFailure(key);
          return;
        }

        if (messageLoadDelayMs > 0) {
          await delay(messageLoadDelayMs, signal);
        }
        throwIfAborted(signal);
        const stillReady = adapter.isChatReady
          ? adapter.isChatReady(currentRow)
          : await adapter.waitForChatReady(currentRow, {signal, timeoutMs});
        throwIfAborted(signal);
        if (!stillReady) {
          markFailure(key);
          return;
        }

        let unreadCleared = false;
        const unreadChunks = Number.isSafeInteger(initialUnreadMessageCount) && initialUnreadMessageCount > 0
          ? Math.ceil(initialUnreadMessageCount / unreadMessagesPerScrollChunk)
          : 1;
        const maxMessageScrollAttempts = messageScrollAttemptsPerChunk * unreadChunks;
        for (let scrollAttempt = 1; scrollAttempt <= maxMessageScrollAttempts; scrollAttempt += 1) {
          throwIfAborted(signal);
          report({
            phase: "chat-scroll",
            key,
            scrollAttempt,
            maxScrollAttempts: maxMessageScrollAttempts,
            unreadMessageCount: initialUnreadMessageCount,
            attempted: processed.size,
            total: discovered.size,
            visited,
            failed,
          });
          if (await adapter.scrollMessagesToBottom(currentRow, {signal, scrollAttempt}) === false) {
            markFailure(key);
            return;
          }

          await adapter.waitForScrollSettled?.(currentRow, {signal, scrollAttempt});
          throwIfAborted(signal);
          const stillActive = adapter.isChatReady
            ? await adapter.isChatReady(currentRow)
            : await adapter.waitForChatReady(currentRow, {signal, timeoutMs});
          throwIfAborted(signal);
          if (!stillActive) {
            markFailure(key);
            return;
          }

          if (adapter.isChatUnread) {
            const unread = await adapter.isChatUnread(key);
            throwIfAborted(signal);
            if (unread === false) {
              unreadCleared = true;
              break;
            }
            if (unread !== true) {
              markFailure(key, "the chat's unread status is unavailable");
              return;
            }
          } else {
            unreadCleared = true;
            break;
          }
        }

        if (!unreadCleared) {
          markFailure(key, `the unread indicator remained after ${maxMessageScrollAttempts} bottom scrolls`);
          return;
        }
        visited += 1;
        report({phase: "chat-done", key, attempted: processed.size, total: discovered.size, visited, failed});
      } catch (error) {
        if (error?.name === "AbortError" || error?.fatal) {
          throw error;
        }
        markFailure(key);
      }
    };

    report({phase: "discovery-start", discovered: 0, pages: 0, attempted: 0, visited, failed});
    const reset = adapter.resetList?.();
    if (reset === false) {
      throw new Error("Could not reset Telegram's chat list before scanning.");
    }
    await waitForListUpdate();
    throwIfAborted(signal);
    let rows = adapter.getRows();
    collectRows(rows);

    while (pages < maxPages) {
      throwIfAborted(signal);
      pages += 1;
      const pageState = adapter.scrollList();
      await waitForListUpdate();
      throwIfAborted(signal);

      rows = adapter.getRows();
      const {newlyLoadedRows, newlyDiscoveredUnread} = collectRows(rows);

      report({
        phase: "discovery-progress",
        discovered: discovered.size,
        pages,
        attempted: processed.size,
        visited,
        failed,
      });

      if (pageState?.atEnd && !pageState.moved && !newlyLoadedRows && !newlyDiscoveredUnread) {
        stableEndPasses += 1;
        if (stableEndPasses >= 2) {
          complete = true;
          break;
        }
      } else {
        stableEndPasses = 0;
      }
    }

    const chatQueue = [...discovered.values()];
    report({
      phase: "discovery-done",
      discovered: chatQueue.length,
      pages,
      complete,
      attempted: processed.size,
      visited,
      failed,
    });

    if (chatQueue.length > 0 && adapter.resetList) {
      const processingReset = adapter.resetList();
      if (processingReset === false) {
        throw new Error("Could not reset Telegram's chat list before opening discovered chats.");
      }
      await waitForListUpdate();
      throwIfAborted(signal);
    }

    let processingAtEnd = false;
    let processingStopped = false;
    let processingPages = 0;
    for (const chat of chatQueue) {
      throwIfAborted(signal);
      let row = findLiveChat(chat.key);
      while (!row && !processingAtEnd && !processingStopped && processingPages < maxPages) {
        throwIfAborted(signal);
        const pageState = adapter.scrollList?.();
        if (!pageState) {
          processingStopped = true;
          break;
        }
        processingPages += 1;
        await waitForListUpdate();
        throwIfAborted(signal);
        row = findLiveChat(chat.key);
        if (!pageState.moved) {
          processingAtEnd = Boolean(pageState.atEnd);
          processingStopped = !pageState.atEnd;
        }
      }
      await processChat(chat);
    }

    return {attempted: processed.size, visited, failed, pages, complete};
  }

  globalThis.TelegramUnreadCore = {
    delay,
    getChatClickPoint,
    findChatListScroller,
    findChatRows,
    findMessageHistoryScroller,
    findScrollableElement,
    findUnreadRows,
    getChatKey,
    getChatLabel,
    getUnreadMessageCount,
    isChatSelected,
    isUnreadRow,
    resetListScroll,
    scanUnreadChats,
    scrollListStep,
    scrollMessageHistoryToBottom,
    scrollToBottom,
    waitFor,
    waitForListSettled,
  };
})();