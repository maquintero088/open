import assert from "node:assert/strict";
import test from "node:test";
import "../core.js";

const {
  getChatClickPoint,
  findChatListScroller,
  findMessageHistoryScroller,
  findScrollableElement,
  findUnreadRows,
  getChatKey,
  isChatSelected,
  isUnreadRow,
  getUnreadMessageCount,
  resetListScroll,
  scanUnreadChats,
  scrollListStep,
  scrollMessageHistoryToBottom,
  scrollToBottom,
  waitForListSettled,
} = globalThis.TelegramUnreadCore;

class FixtureClassList extends Set {
  contains(name) {
    return this.has(name);
  }
}

class FixtureElement {
  constructor({classes = [], text = "", attributes = {}, children = []} = {}) {
    this.classList = new FixtureClassList(classes);
    this.textContent = text;
    this.innerText = text;
    this.attributes = new Map(Object.entries(attributes));
    this.children = [];
    this.parentElement = null;
    this.scrollTop = 0;
    this.scrollHeight = 0;
    this.clientHeight = 0;
    this.events = [];
    this.visible = true;
    for (const child of children) {
      this.append(child);
    }
  }

  append(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  get dataset() {
    return Object.fromEntries(
      [...this.attributes].flatMap(([name, value]) => {
        const match = name.match(/^data-(.+)$/);
        return match ? [[match[1].replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()), value]] : [];
      }),
    );
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  querySelectorAll(selector) {
    const selectors = selector.split(",").map((part) => part.trim());
    const matches = [];
    const visit = (node) => {
      for (const child of node.children) {
        if (selectors.some((part) => child.matches(part))) {
          matches.push(child);
        }
        visit(child);
      }
    };
    visit(this);
    return matches;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  matches(selector) {
    if (selector === "*") {
      return true;
    }
    const classes = [...selector.matchAll(/\.([\w-]+)/g)].map((match) => match[1]);
    const attributes = [...selector.matchAll(/\[([\w-]+)(?:=["']?([^\]"']+)["']?)?\]/g)];
    if (classes.length || attributes.length) {
      return (
        classes.every((name) => this.classList.contains(name)) &&
        attributes.every(([, name, value]) =>
          value === undefined
            ? this.attributes.has(name)
            : this.getAttribute(name) === value,
        )
      );
    }
    return false;
  }

  getClientRects() {
    return this.visible ? [{}] : [];
  }

  contains(target) {
    return target === this || this.children.some((child) => child.contains(target));
  }

  scrollTo({top}) {
    this.scrollTop = top;
  }

  dispatchEvent(event) {
    this.events.push(event.type);
    return true;
  }

  click() {
    this.clicked = true;
  }
}

function chat(key, unreadCount = null, {classes = [], label = key} = {}) {
  const children = unreadCount === null
    ? []
    : [new FixtureElement({classes: ["badge"], text: String(unreadCount)})];
  return new FixtureElement({
    classes: ["chatlist-chat", ...classes],
    attributes: {href: `#/chat/${key}`, "aria-label": label},
    children,
  });
}

test("detects positive unread badges and explicit unread markers only", () => {
  const root = new FixtureElement({children: [
    chat("counted", "3"),
    chat("zero", "0"),
    chat("marked", null, {classes: ["unread-mark"]}),
    chat("read"),
  ]});

  assert.deepEqual(findUnreadRows(root).map(getChatKey), ["href:#/chat/counted", "href:#/chat/marked"]);
});

test("reads numeric unread message counts from Telegram badges", () => {
  const counted = chat("counted", "250");
  const attributed = chat("attributed");
  attributed.append(new FixtureElement({classes: ["badge", "unread"], attributes: {"data-unread-count": "101"}}));
  const marked = chat("marked", null, {classes: ["unread-mark"]});

  assert.equal(getUnreadMessageCount(counted), 250);
  assert.equal(getUnreadMessageCount(attributed), 101);
  assert.equal(getUnreadMessageCount(marked), null);
});

test("scrolls the visible list incrementally and message history to its bottom", () => {
  const scroller = new FixtureElement({classes: ["scrollable-y"]});
  scroller.scrollHeight = 1000;
  scroller.clientHeight = 200;
  scroller.scrollTop = 320;
  const listRoot = new FixtureElement({children: [scroller]});

  assert.equal(findScrollableElement(listRoot), scroller);
  assert.equal(resetListScroll(listRoot), true);
  assert.equal(scroller.scrollTop, 0);
  const step = scrollListStep(listRoot);
  assert.deepEqual(step, {found: true, atEnd: false, moved: true});
  assert.equal(scroller.scrollTop, 100);
  assert.equal(scrollToBottom(listRoot), true);
  assert.equal(scroller.scrollTop, 800);
  assert.ok(scroller.events.includes("scroll"));
});

test("keeps list scrolling within a fraction of a small viewport", () => {
  const scroller = new FixtureElement({classes: ["scrollable-y"]});
  scroller.scrollHeight = 500;
  scroller.clientHeight = 60;
  const result = scrollListStep(new FixtureElement({children: [scroller]}));

  assert.deepEqual(result, {found: true, atEnd: false, moved: true});
  assert.equal(scroller.scrollTop, 30);
});

test("waits through the minimum settle interval and resets quiet time when unread state changes", async () => {
  const row = chat("settling");
  const events = [];
  setTimeout(() => {
    row.append(new FixtureElement({classes: ["badge", "unread"], text: "1"}));
    events.push("unread");
  }, 15);
  const startedAt = Date.now();

  await waitForListSettled(() => [row], {
    minimumWaitMs: 20,
    quietMs: 12,
    pollIntervalMs: 2,
    timeoutMs: 100,
  });

  assert.deepEqual(events, ["unread"]);
  assert.ok(Date.now() - startedAt >= 30);
  assert.equal(isUnreadRow(row), true);
});

test("fails with an actionable timeout when the chat list never settles", async () => {
  let identity = 0;
  await assert.rejects(
    waitForListSettled(() => [chat(`changing-${identity++}`)], {
      minimumWaitMs: 0,
      quietMs: 8,
      pollIntervalMs: 1,
      timeoutMs: 25,
    }),
    /chat list kept changing and did not settle/,
  );
});

test("stops a list-settling wait immediately when cancelled", async () => {
  const controller = new AbortController();
  const wait = waitForListSettled(() => [], {
    minimumWaitMs: 0,
    quietMs: 1000,
    pollIntervalMs: 2,
    timeoutMs: 2000,
    signal: controller.signal,
  });
  setTimeout(() => controller.abort(), 5);

  await assert.rejects(wait, {name: "AbortError"});
});

test("waits after resetting the list and after every scroll step", async () => {
  const events = [];
  const result = await scanUnreadChats({
    resetList: () => events.push("reset"),
    getRows: () => {
      events.push("rows");
      return [];
    },
    scrollList: () => {
      events.push("scroll");
      return {atEnd: true, moved: false};
    },
    waitForListUpdate: async () => events.push("settled"),
  }, {maxPages: 1, listWaitMs: 0, messageLoadDelayMs: 0});

  assert.deepEqual(events, ["reset", "settled", "rows", "scroll", "settled", "rows"]);
  assert.equal(result.complete, false);
});

test("selects the screenshot's visible filter list instead of a hidden folder", () => {
  const hiddenList = new FixtureElement({classes: ["scrollable", "scrollable-y"], attributes: {"data-filter-id": "2"}});
  hiddenList.visible = false;
  hiddenList.append(new FixtureElement({classes: ["chatlist"], attributes: {"data-autonomous": "0"}, children: [
    new FixtureElement({
      classes: ["rp", "row", "row-clickable", "chatlist-chat", "is-muted"],
      attributes: {href: "#-100", "data-peer-id": "-100"},
      children: [new FixtureElement({classes: ["dialog-subtitle-badge", "badge", "unread", "is-visible"], text: "2"})],
    }),
  ]}));

  const visibleList = new FixtureElement({classes: ["scrollable", "scrollable-y"], attributes: {"data-filter-id": "1"}});
  visibleList.append(new FixtureElement({classes: ["chatlist"], attributes: {"data-autonomous": "0"}, children: [
    new FixtureElement({
      classes: ["rp", "row", "row-clickable", "chatlist-chat", "is-muted"],
      attributes: {href: "#-2046829123", "data-peer-id": "-2046829123"},
      children: [new FixtureElement({classes: ["dialog-subtitle-badge", "badge", "unread", "is-visible"], text: "3"})],
    }),
  ]}));
  const leftColumn = new FixtureElement({children: [hiddenList, visibleList]});

  assert.equal(findChatListScroller(leftColumn), visibleList);
  assert.deepEqual(findUnreadRows(visibleList).map(getChatKey), ["href:#-2046829123"]);
});

test("finds and scrolls the active chat history, not another scrollable pane", () => {
  const unrelated = new FixtureElement({classes: ["scrollable", "scrollable-y"]});
  unrelated.scrollHeight = 900;
  unrelated.clientHeight = 300;
  const historyScroller = new FixtureElement({classes: ["scrollable", "scrollable-y"]});
  historyScroller.scrollHeight = 1800;
  historyScroller.clientHeight = 600;
  const bubbles = new FixtureElement({classes: ["bubbles", "has-groups"], children: [
    new FixtureElement({classes: ["bubbles-inner"]}),
  ]});
  historyScroller.append(bubbles);
  const center = new FixtureElement({
    classes: ["scrollable", "scrollable-y"],
    children: [unrelated, historyScroller],
  });
  center.scrollHeight = 1200;
  center.clientHeight = 400;

  assert.equal(findMessageHistoryScroller(center), historyScroller);
  assert.equal(scrollMessageHistoryToBottom(center), true);
  assert.equal(historyScroller.scrollTop, 1200);
  assert.equal(unrelated.scrollTop, 0);
  assert.equal(center.scrollTop, 0);
});

test("does not treat a stale or different chat row as the selected conversation", () => {
  const row = new FixtureElement({
    classes: ["chatlist-chat"],
    attributes: {href: "#-2046829123", "data-peer-id": "-2046829123"},
  });

  assert.equal(isChatSelected(row, getChatKey(row), "#-2046829123"), true);
  assert.equal(isChatSelected(row, getChatKey(row), "#-999"), false);
  assert.equal(isChatSelected(null, getChatKey(row), "#-2046829123"), false);
});

test("finds a visible point inside a chat row and rejects obscured or detached rows", () => {
  const inside = {closest: () => null};
  const control = {closest: () => control};
  const overlay = {closest: () => null};
  const view = {innerWidth: 800, innerHeight: 600};
  const document = {
    defaultView: view,
    elementFromPoint: () => inside,
  };
  const row = {
    ownerDocument: document,
    getBoundingClientRect: () => ({left: 100, top: 100, right: 300, bottom: 180, width: 200, height: 80}),
    contains: (target) => target === row || target === inside || target === control,
  };

  assert.deepEqual(getChatClickPoint(row), {x: 124, y: 140});

  document.elementFromPoint = () => control;
  assert.equal(getChatClickPoint(row), null);
  document.elementFromPoint = () => overlay;
  assert.equal(getChatClickPoint(row), null);
  document.elementFromPoint = () => inside;
  row.isConnected = false;
  assert.equal(getChatClickPoint(row), null);
});

test("counts a virtualized row removed during opening as failed, not scrolled", async () => {
  const row = chat("-2046829123", "2");
  const key = getChatKey(row);
  let rowPresent = true;
  let scrollCalls = 0;
  const result = await scanUnreadChats({
    getRows: () => rowPresent ? [row] : [],
    findChat: (currentKey) => rowPresent && currentKey === key ? row : null,
    openChat: () => {
      rowPresent = false;
    },
    waitForChatReady: (_currentRow, {signal}) =>
      globalThis.TelegramUnreadCore.waitFor(
        () => isChatSelected(rowPresent ? row : null, key, "#-2046829123"),
        {signal, timeoutMs: 1, intervalMs: 1},
      ),
    scrollMessagesToBottom: () => {
      scrollCalls += 1;
      return true;
    },
    scrollList: () => ({atEnd: true, moved: false}),
    waitForListUpdate: async () => {},
  }, {maxPages: 10, listWaitMs: 0, messageLoadDelayMs: 0});

  assert.equal(scrollCalls, 0);
  assert.deepEqual(result, {attempted: 1, visited: 0, failed: 1, pages: 2, complete: true});
});

test("scans unread chats across list pages without revisiting processed rows", async () => {
  const rows = [chat("one", "1"), chat("two", "2"), chat("three", "1")];
  const pages = [[rows[0], rows[1]], [rows[1], rows[2]], [rows[2]]];
  let pageIndex = 0;
  const opened = [];
  const scrolled = [];
  const result = await scanUnreadChats({
    getRows: () => pages[pageIndex],
    findChat: (key) => rows.find((row) => getChatKey(row) === key),
    openChat: (row) => opened.push(getChatKey(row)),
    waitForChatReady: async () => true,
    scrollMessagesToBottom: (row) => {
      scrolled.push(getChatKey(row));
      return true;
    },
    scrollList: () => {
      if (pageIndex < pages.length - 1) {
        pageIndex += 1;
        return {atEnd: pageIndex === pages.length - 1, moved: true};
      }
      return {atEnd: true, moved: false};
    },
    waitForListUpdate: async () => {},
  }, {maxPages: 20, listWaitMs: 0, messageLoadDelayMs: 0});

  assert.deepEqual(opened, ["href:#/chat/one", "href:#/chat/two", "href:#/chat/three"]);
  assert.deepEqual(scrolled, opened);
  assert.deepEqual(result, {attempted: 3, visited: 3, failed: 0, pages: 4, complete: true});
});

test("discovers unread chats across the full list before opening any chat", async () => {
  const first = chat("discovered-first", "1");
  const second = chat("discovered-second", "2");
  const pages = [[first], [second]];
  const events = [];
  let pageIndex = 0;
  let resets = 0;

  const result = await scanUnreadChats({
    resetList: () => {
      resets += 1;
      pageIndex = 0;
      events.push(resets === 1 ? "discovery-reset" : "processing-reset");
    },
    getRows: () => pages[pageIndex],
    findChat: (key) => pages[pageIndex].find((row) => getChatKey(row) === key) ?? null,
    openChat: (row) => {
      events.push(`open:${getChatKey(row)}`);
    },
    waitForChatReady: async () => true,
    scrollMessagesToBottom: () => true,
    scrollList: () => {
      if (pageIndex === 0) {
        pageIndex = 1;
        events.push("discovery-scroll");
        return {atEnd: true, moved: true};
      }
      if (resets === 1) {
        events.push("discovery-end-check");
      } else {
        events.push("processing-scroll");
      }
      return {atEnd: true, moved: false};
    },
    waitForListUpdate: async () => {},
  }, {maxPages: 10, listWaitMs: 0, messageLoadDelayMs: 0});

  assert.ok(events.indexOf("processing-reset") < events.indexOf(`open:${getChatKey(first)}`));
  assert.ok(events.indexOf("discovery-end-check") < events.indexOf(`open:${getChatKey(first)}`));
  assert.deepEqual(events.filter((event) => event.startsWith("open:")), [
    `open:${getChatKey(first)}`,
    `open:${getChatKey(second)}`,
  ]);
  assert.deepEqual(result, {attempted: 2, visited: 2, failed: 0, pages: 3, complete: true});
});

test("scrolls a discovered chat into a clickable position before opening it", async () => {
  const row = chat("offscreen-discovered", "1");
  let listPosition = 0;
  let resets = 0;
  let opened = false;
  const result = await scanUnreadChats({
    resetList: () => {
      resets += 1;
      listPosition = 0;
    },
    getRows: () => [row],
    findChat: () => row,
    canOpenChat: () => listPosition > 0,
    openChat: () => {
      opened = true;
      assert.equal(listPosition, 1);
      assert.equal(resets, 2);
    },
    waitForChatReady: async () => true,
    scrollMessagesToBottom: () => true,
    scrollList: () => {
      if (listPosition === 0) {
        listPosition = 1;
        return {atEnd: true, moved: true};
      }
      return {atEnd: true, moved: false};
    },
    waitForListUpdate: async () => {},
  }, {maxPages: 10, listWaitMs: 0, messageLoadDelayMs: 0});

  assert.equal(opened, true);
  assert.deepEqual(result, {attempted: 1, visited: 1, failed: 0, pages: 3, complete: true});
});

test("opens unread badges and rows that appear after a list swipe", async () => {
  const row = chat("late-unread");
  const rows = [row];
  let scrolls = 0;
  const opened = [];
  const result = await scanUnreadChats({
    getRows: () => rows,
    findChat: (key) => rows.find((currentRow) => getChatKey(currentRow) === key) ?? null,
    openChat: (currentRow) => opened.push(getChatKey(currentRow)),
    waitForChatReady: async () => true,
    scrollMessagesToBottom: () => true,
    scrollList: () => {
      scrolls += 1;
      if (scrolls === 1) {
        setTimeout(() => {
          row.append(new FixtureElement({classes: ["badge", "unread"], text: "1"}));
          rows.push(chat("late-row", "1"));
        }, 15);
        return {atEnd: true, moved: true};
      }
      return {atEnd: true, moved: false};
    },
    waitForListUpdate: (options) => waitForListSettled(() => rows, {
      ...options,
      minimumWaitMs: 10,
      quietMs: 10,
      pollIntervalMs: 2,
      timeoutMs: 100,
    }),
  }, {maxPages: 10, listWaitMs: 0, messageLoadDelayMs: 0});

  assert.deepEqual(opened, [getChatKey(row), getChatKey(rows[1])]);
  assert.deepEqual(result, {attempted: 2, visited: 2, failed: 0, pages: 3, complete: true});
});

test("collects unread chats across virtualized list positions before opening them", async () => {
  const first = chat("first-live", "1");
  const temporarilyMissing = chat("returns-later", "1");
  const newlyVisible = chat("newly-visible", "1");
  const pages = [
    [first, temporarilyMissing],
    [first, newlyVisible],
    [first, temporarilyMissing],
  ];
  let pageIndex = 0;
  let resets = 0;
  const opened = [];
  const events = [];

  const result = await scanUnreadChats({
    resetList: () => {
      resets += 1;
      pageIndex = 0;
      events.push(resets === 1 ? "discovery-reset" : "processing-reset");
    },
    getRows: () => pages[pageIndex],
    findChat: (key) => pages[pageIndex].find((row) => getChatKey(row) === key) ?? null,
    openChat: (row) => {
      const key = getChatKey(row);
      opened.push(key);
      events.push(`open:${key}`);
    },
    waitForChatReady: async () => true,
    scrollMessagesToBottom: () => true,
    scrollList: () => {
      if (pageIndex < pages.length - 1) {
        pageIndex += 1;
        events.push(resets === 1 ? "discovery-scroll" : "processing-scroll");
        return {atEnd: pageIndex === pages.length - 1, moved: true};
      }
      events.push(resets === 1 ? "discovery-end-check" : "processing-end-check");
      return {atEnd: true, moved: false};
    },
    waitForListUpdate: async () => {},
  }, {maxPages: 10, listWaitMs: 0, messageLoadDelayMs: 0});

  assert.ok(events.indexOf("processing-reset") < events.indexOf(`open:${getChatKey(first)}`));
  assert.ok(events.indexOf("discovery-end-check") < events.indexOf(`open:${getChatKey(first)}`));
  assert.deepEqual(opened, [
    getChatKey(first),
    getChatKey(temporarilyMissing),
    getChatKey(newlyVisible),
  ]);
  assert.deepEqual(result, {attempted: 3, visited: 3, failed: 0, pages: 4, complete: true});
});

test("waits for each asynchronous chat activation before starting the next chat", async () => {
  const rows = [chat("first", "1"), chat("second", "1")];
  const events = [];
  const readyAt = new Map();
  const scrolledAt = new Map();
  const readyChecks = new Map();
  const result = await scanUnreadChats({
    getRows: () => rows,
    findChat: (key) => rows.find((row) => getChatKey(row) === key),
    openChat: async (row) => {
      const key = getChatKey(row);
      events.push(`click-start:${key}`);
      await new Promise((resolve) => setTimeout(resolve, 5));
      events.push(`click-done:${key}`);
      return true;
    },
    waitForChatReady: async (row) => {
      const key = getChatKey(row);
      const checks = (readyChecks.get(key) ?? 0) + 1;
      readyChecks.set(key, checks);
      events.push(`${checks === 1 ? "ready" : "ready-after-delay"}:${key}`);
      if (checks === 1) {
        readyAt.set(key, Date.now());
      }
      return true;
    },
    scrollMessagesToBottom: (row) => {
      const key = getChatKey(row);
      events.push(`scroll:${key}`);
      scrolledAt.set(key, Date.now());
      return true;
    },
    scrollList: () => ({atEnd: true, moved: false}),
    waitForListUpdate: async () => {},
  }, {maxPages: 10, listWaitMs: 0, messageLoadDelayMs: 20});

  assert.deepEqual(events, [
    "click-start:href:#/chat/first",
    "click-done:href:#/chat/first",
    "ready:href:#/chat/first",
    "ready-after-delay:href:#/chat/first",
    "scroll:href:#/chat/first",
    "ready-after-delay:href:#/chat/first",
    "click-start:href:#/chat/second",
    "click-done:href:#/chat/second",
    "ready:href:#/chat/second",
    "ready-after-delay:href:#/chat/second",
    "scroll:href:#/chat/second",
    "ready-after-delay:href:#/chat/second",
  ]);
  assert.ok([...readyAt].every(([key, time]) => scrolledAt.get(key) - time >= 15));
  assert.equal(result.visited, 2);
});

test("does not scroll if the active chat changes during the message loading delay", async () => {
  const row = chat("selection-changed", "1");
  let readinessChecks = 0;
  let scrollCalls = 0;
  const result = await scanUnreadChats({
    getRows: () => [row],
    openChat: () => {},
    waitForChatReady: async () => ++readinessChecks === 1,
    scrollMessagesToBottom: () => {
      scrollCalls += 1;
      return true;
    },
    scrollList: () => ({atEnd: true, moved: false}),
    waitForListUpdate: async () => {},
  }, {maxPages: 10, listWaitMs: 0, messageLoadDelayMs: 10});

  assert.equal(scrollCalls, 0);
  assert.deepEqual(result, {attempted: 1, visited: 0, failed: 1, pages: 2, complete: true});
});

test("repeats bottom scrolling until the chat unread state clears", async () => {
  const row = chat("many-unread", "12");
  let unread = true;
  let scrollCalls = 0;
  const result = await scanUnreadChats({
    getRows: () => [row],
    findChat: () => row,
    openChat: () => {},
    waitForChatReady: async () => true,
    isChatUnread: () => unread,
    scrollMessagesToBottom: () => {
      scrollCalls += 1;
      if (scrollCalls === 3) {
        unread = false;
      }
      return true;
    },
    waitForScrollSettled: async () => {},
    scrollList: () => ({atEnd: true, moved: false}),
    waitForListUpdate: async () => {},
  }, {maxPages: 10, maxMessageScrollAttempts: 5, listWaitMs: 0, messageLoadDelayMs: 0});

  assert.equal(scrollCalls, 3);
  assert.deepEqual(result, {attempted: 1, visited: 1, failed: 0, pages: 2, complete: true});
});

test("fails a chat when its unread indicator remains after the scroll safety limit", async () => {
  const row = chat("still-unread", "25");
  let scrollCalls = 0;
  const progress = [];
  const result = await scanUnreadChats({
    getRows: () => [row],
    findChat: () => row,
    openChat: () => {},
    waitForChatReady: async () => true,
    isChatUnread: () => true,
    scrollMessagesToBottom: () => {
      scrollCalls += 1;
      return true;
    },
    waitForScrollSettled: async () => {},
    scrollList: () => ({atEnd: true, moved: false}),
    waitForListUpdate: async () => {},
  }, {
    maxPages: 10,
    maxMessageScrollAttempts: 2,
    listWaitMs: 0,
    messageLoadDelayMs: 0,
    onProgress: (nextProgress) => progress.push(nextProgress),
  });

  assert.equal(scrollCalls, 2);
  assert.equal(progress.find((entry) => entry.phase === "chat-failed").reason,
    "the unread indicator remained after 2 bottom scrolls");
  assert.deepEqual(result, {attempted: 1, visited: 0, failed: 1, pages: 2, complete: true});
});

test("scales the scroll safety limit by each 100 unread messages captured before opening", async () => {
  for (const [unreadCount, expectedAttempts] of [[1, 2], [100, 2], [101, 4], [250, 6]]) {
    const row = chat(`scaled-${unreadCount}`, String(unreadCount));
    let scrollCalls = 0;
    let badgeCountAtOpen;
    await scanUnreadChats({
      getRows: () => [row],
      findChat: () => row,
      getUnreadMessageCount: () => getUnreadMessageCount(row),
      openChat: () => {
        badgeCountAtOpen = getUnreadMessageCount(row);
        row.children[0].textContent = "0";
      },
      waitForChatReady: async () => true,
      isChatUnread: () => true,
      scrollMessagesToBottom: () => {
        scrollCalls += 1;
        return true;
      },
      waitForScrollSettled: async () => {},
      scrollList: () => ({atEnd: true, moved: false}),
      waitForListUpdate: async () => {},
    }, {
      maxPages: 10,
      maxMessageScrollAttempts: 2,
      unreadMessagesPerScrollChunk: 100,
      listWaitMs: 0,
      messageLoadDelayMs: 0,
    });

    assert.equal(badgeCountAtOpen, unreadCount);
    assert.equal(scrollCalls, expectedAttempts, `${unreadCount} unread messages`);
  }
});

test("stop during repeated scrolling prevents another bottom-scroll attempt", async () => {
  const row = chat("stop-scrolling", "12");
  const controller = new AbortController();
  let scrollCalls = 0;
  const scan = scanUnreadChats({
    getRows: () => [row],
    findChat: () => row,
    openChat: () => {},
    waitForChatReady: async () => true,
    isChatUnread: () => true,
    scrollMessagesToBottom: () => {
      scrollCalls += 1;
      return true;
    },
    waitForScrollSettled: (_currentRow, {signal}) => globalThis.TelegramUnreadCore.delay(1000, signal),
    scrollList: () => ({atEnd: true, moved: false}),
    waitForListUpdate: async () => {},
  }, {signal: controller.signal, maxPages: 10, listWaitMs: 0, messageLoadDelayMs: 0});
  setTimeout(() => controller.abort(), 5);

  await assert.rejects(scan, {name: "AbortError"});
  assert.equal(scrollCalls, 1);
});

test("stops the scan on a fatal debugger click failure", async () => {
  const rows = [chat("blocked", "1"), chat("must-not-open", "1")];
  const opened = [];
  const clickError = Object.assign(new Error("Debugger click failed"), {fatal: true});

  await assert.rejects(scanUnreadChats({
    getRows: () => rows,
    openChat: async (row) => {
      opened.push(getChatKey(row));
      throw clickError;
    },
    waitForChatReady: async () => true,
    scrollMessagesToBottom: () => true,
    scrollList: () => ({atEnd: true, moved: false}),
    waitForListUpdate: async () => {},
  }, {maxPages: 10, listWaitMs: 0, messageLoadDelayMs: 0}), {message: "Debugger click failed"});

  assert.deepEqual(opened, ["href:#/chat/blocked"]);
});

test("stop signal aborts an in-progress asynchronous click before another chat opens", async () => {
  const rows = [chat("clicking", "1"), chat("must-not-open", "1")];
  const controller = new AbortController();
  const opened = [];
  const scan = scanUnreadChats({
    getRows: () => rows,
    openChat: (row, {signal}) => new Promise((resolve, reject) => {
      opened.push(getChatKey(row));
      signal.addEventListener("abort", () => {
        const error = new Error("stopped");
        error.name = "AbortError";
        reject(error);
      }, {once: true});
    }),
    waitForChatReady: async () => true,
    scrollMessagesToBottom: () => true,
    scrollList: () => ({atEnd: true, moved: false}),
    waitForListUpdate: async () => {},
  }, {signal: controller.signal, maxPages: 10, listWaitMs: 0, messageLoadDelayMs: 0});
  setTimeout(() => controller.abort(), 5);

  await assert.rejects(scan, {name: "AbortError"});
  assert.deepEqual(opened, ["href:#/chat/clicking"]);
});

test("stop during the message loading delay prevents scrolling or opening another chat", async () => {
  const rows = [chat("loading", "1"), chat("must-not-open", "1")];
  const controller = new AbortController();
  const opened = [];
  let scrollCalls = 0;
  const scan = scanUnreadChats({
    getRows: () => rows,
    openChat: (row) => opened.push(getChatKey(row)),
    waitForChatReady: async () => true,
    scrollMessagesToBottom: () => {
      scrollCalls += 1;
      return true;
    },
    scrollList: () => ({atEnd: true, moved: false}),
    waitForListUpdate: async () => {},
  }, {signal: controller.signal, maxPages: 10, listWaitMs: 0, messageLoadDelayMs: 1000});
  setTimeout(() => controller.abort(), 5);

  await assert.rejects(scan, {name: "AbortError"});
  assert.deepEqual(opened, ["href:#/chat/loading"]);
  assert.equal(scrollCalls, 0);
});

test("waits for delayed chat rendering before scrolling", async () => {
  const row = chat("delayed", "1");
  let ready = false;
  let scrolled = false;
  const result = await scanUnreadChats({
    getRows: () => [row],
    openChat: () => {},
    waitForChatReady: async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      ready = true;
      return ready;
    },
    scrollMessagesToBottom: () => {
      scrolled = ready;
      return true;
    },
    scrollList: () => ({atEnd: true, moved: false}),
    waitForListUpdate: async () => {},
  }, {maxPages: 10, listWaitMs: 0, messageLoadDelayMs: 10});

  assert.equal(scrolled, true);
  assert.equal(result.visited, 1);
});

test("continues after a bounded chat timeout and counts the failure", async () => {
  const first = chat("timeout", "1");
  const second = chat("healthy", "1");
  let attempts = 0;
  const result = await scanUnreadChats({
    getRows: () => [first, second],
    openChat: () => {},
    waitForChatReady: async () => ++attempts > 1,
    scrollMessagesToBottom: () => true,
    scrollList: () => ({atEnd: true, moved: false}),
    waitForListUpdate: async () => {},
  }, {maxPages: 10, listWaitMs: 0, messageLoadDelayMs: 0});

  assert.deepEqual(result, {attempted: 2, visited: 1, failed: 1, pages: 2, complete: true});
});

test("stop signal aborts an in-progress chat wait", async () => {
  const row = chat("cancel", "1");
  const controller = new AbortController();
  const scan = scanUnreadChats({
    getRows: () => [row],
    openChat: () => {},
    waitForChatReady: (_currentRow, {signal}) => new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => {
        const error = new Error("stopped");
        error.name = "AbortError";
        reject(error);
      }, {once: true});
    }),
    scrollMessagesToBottom: () => true,
    scrollList: () => ({atEnd: true, moved: false}),
    waitForListUpdate: async () => {},
  }, {signal: controller.signal, maxPages: 10, listWaitMs: 0, messageLoadDelayMs: 0});
  setTimeout(() => controller.abort(), 5);

  await assert.rejects(scan, {name: "AbortError"});
});