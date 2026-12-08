# open
Algo de Canvas, WebAssembly y más

## Review LinkedIn job alerts

Load the `extension` folder as an unpacked extension from `chrome://extensions`
in Chrome, and leave it enabled. Then run `npm run start-jobs -- 0` to search
the first Gmail account, or replace `0` with another non-negative Gmail account
index. The extension opens the first alert email in the Gmail tab. After you
return to the results list, it opens the next email in that same tab. LinkedIn
job-card links found in each email open in background tabs.

The extension uses your existing Gmail session. It only opens alert emails and
LinkedIn job links; it does not save jobs, fill application forms, or submit
applications.

## Optional: LinkedIn application helper

Load the `extension-auto-apply` folder as an unpacked extension at
`chrome://extensions`. On a visible LinkedIn job page, it saves the job. For
Easy Apply, it proceeds only through valid, already-completed steps and submits
without a final confirmation; missing answers or form errors stop for manual
review. If there is no Easy Apply button, it opens LinkedIn's external Apply
link in a new tab, but does not interact with or submit forms on that site.
Background job tabs are not automatically processed.
