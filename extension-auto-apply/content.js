(() => {
  const MAX_WAIT_MS = 30000;
  const SAVE_BUTTON_WAIT_MS = 60000;
  const MAX_FORM_STEPS = 20;
  const STATE_PREFIX = "linkedin-auto-apply:";
  const JOB_PATH = window.location.pathname;
  const STATE_KEY = `${STATE_PREFIX}${JOB_PATH}`;
  let running = false;

  const delay = (milliseconds) =>
    new Promise((resolve) => window.setTimeout(resolve, milliseconds));

  function isVisible(element) {
    return Boolean(
      element &&
        element.getClientRects().length &&
        getComputedStyle(element).visibility !== "hidden",
    );
  }

  function labelOf(element) {
    return [
      element.getAttribute("aria-label"),
      element.innerText,
      element.textContent,
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
      .toLocaleLowerCase();
  }

  function getPageButtons() {
    return [...document.querySelectorAll("button")].filter(isVisible);
  }

  function getSaveButton() {
    const buttons = getPageButtons().filter((button) => !button.disabled);
    const explicitSaveButton = buttons.find(
      (button) =>
        button.matches(
          'button[aria-label*="save" i], button[title*="save" i], button[data-control-name*="save" i]',
        ) && !isAlreadySaved(button),
    );

    return explicitSaveButton ?? buttons.find(isSaveButton) ?? null;
  }

  function getExternalApplyLink() {
    return [...document.querySelectorAll('a[href]')].find((anchor) => {
      if (!isVisible(anchor) || !/apply|solicitar/i.test(labelOf(anchor))) {
        return false;
      }

      try {
        const url = new URL(anchor.href);
        const isLinkedInSafetyRedirect =
          (url.hostname === "linkedin.com" ||
            url.hostname.endsWith(".linkedin.com")) &&
          url.pathname.startsWith("/safety/go");
        const isExternalHttpsLink =
          url.protocol === "https:" &&
          url.hostname !== "linkedin.com" &&
          !url.hostname.endsWith(".linkedin.com");
        return isLinkedInSafetyRedirect || isExternalHttpsLink;
      } catch {
        return false;
      }
    });
  }

  function isEasyApplyButton(button) {
    const label = labelOf(button);
    return (
      /easy apply|solicitud sencilla|solicitar fácilmente/.test(label) &&
      !/continue|continuar/.test(label)
    );
  }

  function isSaveButton(button) {
    if (button.tagName !== "BUTTON") {
      return false;
    }

    const label = [
      button.getAttribute("aria-label"),
      button.getAttribute("title"),
      button.getAttribute("data-control-name"),
      button.innerText,
      button.textContent,
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
      .toLocaleLowerCase();

    return /\b(save|guardar)(\s+(job|empleo))?\b/.test(label);
  }

  function isAlreadySaved(button) {
    if (button.tagName !== "BUTTON") {
      return false;
    }

    const label = [
      button.getAttribute("aria-label"),
      button.getAttribute("title"),
      button.getAttribute("data-control-name"),
      button.innerText,
      button.textContent,
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
      .toLocaleLowerCase();
    return (
      (button.getAttribute("aria-pressed") === "true" &&
        /save|guardar/.test(label)) ||
      /saved|remove saved|unsave|guardado|quitar de guardados/.test(label)
    );
  }

  function getDialog() {
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(isVisible);
    return dialogs.at(-1) ?? null;
  }

  function getDialogButtons(dialog) {
    return [...dialog.querySelectorAll("button")].filter(
      (button) => isVisible(button) && !button.disabled,
    );
  }

  function getActionButton(dialog) {
    const buttons = getDialogButtons(dialog);
    const labeled = buttons.map((button) => ({
      button,
      label: labelOf(button),
    }));

    return (
      labeled.find(({label}) => /submit(?: application)?|send application|enviar solicitud|enviar/.test(label))
        ?.button ??
      labeled.find(({label}) => /review|revisar/.test(label))?.button ??
      labeled.find(({label}) => /next|continue|siguiente|continuar/.test(label))?.button ??
      null
    );
  }

  function isSubmissionConfirmed() {
    return /application (?:was |has been )?sent|application (?:has been )?submitted|solicitud (?:enviada|se ha enviado)/i.test(
      document.body.innerText,
    );
  }

  function validateRequiredFields(dialog) {
    const invalidNative = [
      ...dialog.querySelectorAll("input:invalid, select:invalid, textarea:invalid"),
    ];
    if (invalidNative.length > 0) {
      return "The form has required or invalid fields. Complete them manually.";
    }

    const requiredControls = [
      ...dialog.querySelectorAll(
        'input[aria-required="true"], select[aria-required="true"], textarea[aria-required="true"], [role="combobox"][aria-required="true"], [contenteditable="true"][aria-required="true"]',
      ),
    ];
    const unanswered = requiredControls.some((control) => {
      if (control.matches('input[type="checkbox"], input[type="radio"]')) {
        const groupName = control.name;
        if (groupName) {
          return !dialog.querySelector(
            `input[name="${CSS.escape(groupName)}"]:checked`,
          );
        }
        return !control.checked;
      }

      return !String(control.value ?? control.textContent ?? "").trim();
    });

    if (unanswered) {
      return "A required application response is missing. Complete it manually.";
    }

    if (
      dialog.querySelector(
        '[aria-invalid="true"], .artdeco-inline-feedback--error, .fb-form-element__error',
      )
    ) {
      return "LinkedIn indicates a form error. Review and correct it manually.";
    }

    return null;
  }

  async function waitFor(predicate, message, timeoutMs = MAX_WAIT_MS) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const value = predicate();
      if (value) {
        return value;
      }
      await delay(250);
    }
    throw new Error(message);
  }

  function saveState(status, detail = "") {
    sessionStorage.setItem(
      STATE_KEY,
      JSON.stringify({status, detail, updatedAt: Date.now()}),
    );
  }

  function stopForManualReview(reason) {
    saveState("manual-review", reason);
    console.warn(`LinkedIn auto-apply stopped: ${reason}`);
  }

  async function saveJob() {
    const saveControl = await waitFor(
      () => {
        const buttons = getPageButtons();
        const alreadySaved = buttons.find(isAlreadySaved);
        if (alreadySaved) {
          return {type: "already-saved"};
        }

        const saveButton = getSaveButton();
        return saveButton ? {type: "save", element: saveButton} : null;
      },
      "Timed out waiting for LinkedIn's Save button.",
      SAVE_BUTTON_WAIT_MS,
    );

    if (saveControl.type === "already-saved") {
      console.info("Job is already saved; continuing to the application link.");
      return "already-saved";
    }

    const saveButton = saveControl.element;
    saveButton.scrollIntoView({block: "center", inline: "center"});
    saveButton.focus({preventScroll: true});
    saveButton.click();

    const saved = await waitFor(
      () => getPageButtons().some(isAlreadySaved),
      "Save button was clicked, but LinkedIn did not confirm the job was saved.",
      10000,
    ).then(
      () => true,
      () => false,
    );
    if (saved) {
      return "saved";
    }

    throw new Error(
      "Save control did not change to a saved state after clicking; stopping before application.",
    );
  }

  async function openEasyApply() {
    const applicationAction = await waitFor(
      () => {
        const easyApplyButton = getPageButtons().find(isEasyApplyButton);
        if (easyApplyButton) {
          return {type: "easy-apply", element: easyApplyButton};
        }

        const externalApplyLink = getExternalApplyLink();
        return externalApplyLink
          ? {type: "external", element: externalApplyLink}
          : null;
      },
      "No LinkedIn Easy Apply or external Apply link was found.",
    );

    if (applicationAction.type === "external") {
      await openExternalApplication(applicationAction.element);
      return false;
    }

    applicationAction.element.click();
    await waitFor(
      getDialog,
      "Easy Apply dialog did not open.",
    );
    return true;
  }

  async function openExternalApplication(applyLink) {
    const stored = sessionStorage.getItem(STATE_KEY);
    if (stored) {
      const {status} = JSON.parse(stored);
      if (status === "external-application-opened") {
        return;
      }
    }

    const result = await chrome.runtime.sendMessage({
      type: "OPEN_EXTERNAL_APPLICATION_URL",
      url: applyLink.href,
    });
    if (result?.error || !result?.opened) {
      throw new Error(result?.error ?? "The external application link did not open.");
    }

    saveState("external-application-opened", applyLink.href);
    console.info("Opened the external application page in a new tab.");
  }

  async function processApplication() {
    if (running || !/^\/jobs\/view\/\d+/.test(JOB_PATH)) {
      return;
    }

    const previousState = sessionStorage.getItem(STATE_KEY);
    if (previousState) {
      const state = JSON.parse(previousState);
      if (
        [
          "submitting",
          "submitted",
          "submission-uncertain",
          "manual-review",
          "external-application-opened",
        ].includes(state.status)
      ) {
        console.info(`LinkedIn auto-apply already ${state.status} for this job.`, state.detail);
        return;
      }
    }

    running = true;
    saveState("starting");
    try {
      await saveJob();
      saveState("saved");
      const hasEasyApply = await openEasyApply();
      if (!hasEasyApply) {
        return;
      }
      saveState("applying");

      for (let step = 0; step < MAX_FORM_STEPS; step += 1) {
        const dialog = getDialog();
        if (!dialog) {
          if (isSubmissionConfirmed()) {
            saveState("submitted");
            console.info("LinkedIn Easy Apply application submitted.");
            return;
          }
          throw new Error("Easy Apply dialog closed before submission was confirmed.");
        }

        const actionButton = getActionButton(dialog);
        if (!actionButton) {
          stopForManualReview(
            "Could not safely identify the next, review, or submit action.",
          );
          return;
        }

        const actionLabel = labelOf(actionButton);
        const dialogText = dialog.innerText;
        const isSubmit = /submit(?: application)?|send application|enviar solicitud|enviar/.test(
          actionLabel,
        );
        const validationError = validateRequiredFields(dialog);
        if (validationError) {
          stopForManualReview(validationError);
          return;
        }

        if (isSubmit) {
          saveState("submitting");
        }
        actionButton.click();

        if (isSubmit) {
          const submitted = await waitFor(
            isSubmissionConfirmed,
            "Submission was not confirmed by LinkedIn.",
            10000,
          ).then(
            () => true,
            () => false,
          );

          if (submitted) {
            saveState("submitted");
            console.info("LinkedIn Easy Apply application submitted.");
          } else {
            saveState(
              "submission-uncertain",
              "LinkedIn did not show a submission confirmation; check the application status before retrying.",
            );
            console.error(
              "Submission status is uncertain. Check LinkedIn before retrying to avoid duplicate applications.",
            );
          }
          return;
        }

        await delay(600);
        const advanced = await waitFor(
          () => {
            const currentDialog = getDialog();
            if (!currentDialog) {
              return true;
            }
            const currentAction = getActionButton(currentDialog);
            return (
              !currentAction ||
              currentAction !== actionButton ||
              labelOf(currentAction) !== actionLabel ||
              currentDialog.innerText !== dialogText
            );
          },
          "The Easy Apply form did not advance after the button was clicked.",
          10000,
        ).then(
          () => true,
          () => false,
        );
        if (!advanced) {
          stopForManualReview(
            "The application did not advance. Review the current form manually.",
          );
          return;
        }
      }

      stopForManualReview(
        `Easy Apply exceeded the ${MAX_FORM_STEPS}-step safety limit.`,
      );
    } catch (error) {
      saveState("error", error.message);
      console.error("LinkedIn auto-apply failed:", error);
    } finally {
      running = false;
    }
  }

  function runWhenTabIsVisible() {
    if (document.visibilityState === "visible") {
      processApplication();
      return;
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
        processApplication();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
  }

  runWhenTabIsVisible();
})();
