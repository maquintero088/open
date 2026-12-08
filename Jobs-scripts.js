/** Gmail: open each job mail */
let r_counter = 0;
let recipient_selectors = ".Cp table tbody tr";
document.querySelectorAll(recipient_selectors)?.item(r_counter).click();
r_counter++;
/** Gmail: open job */
let jobcard_selector = "a[href*=jobcard_body]";
document.querySelector(jobcard_selector).click();
/** LinkedIn: open company website */
document.querySelector('a[href*="safety/go"][aria-label*="Apply"]').click();
/** company website: job application url */
const company_website = window.location.href;
/** LinkedIn: save job */
document.querySelector('button[aria-label*="Save"]').click();
/** Gmail: open job results */
document.querySelector("a[href*=search-results]").click();
/** LinkedIn: open each job */
let j_counter = 0;
document.querySelectorAll("[componentkey=SearchResultsMainContent]>div").item(j_counter).click();
j_counter++;
/** LinkedIn(popup): explore more jobs */
document.querySelector('[componentkey*=ApplyInterceptFooter] a[href*="showHowYouFit"]').click();
/** LinkedIn(popup): continue applying*/
document.querySelector('a[href*="safety/go"]').click();
/** LinkedIn: easy apply */
document.querySelector('button[aria-label*="Easy Apply"]').click();
/** LinkedIn(popup): go to next */
document.querySelector('div[data-sdui-screen*="EasyApply"] footer button').click();
const apply_buttons = document.querySelectorAll('div[data-sdui-screen*="EasyApply"] footer button');
apply_buttons.item(apply_buttons.length - 1).click();
/** LinkedIn(popup): easy application sent */
document.querySelector('div[data-testid*="dialog-content"] button').click();
/** LinkedIn: save job and open company website */
document.querySelector('button[aria-label*="Save"]').click();
document.querySelector('a[href*="safety/go"][aria-label*="Apply"]').click();
/** LinkedIn: save job and easy apply */
document.querySelector('button[aria-label*="Save"]').click();
document.querySelector('button[aria-label*="Easy Apply"]').click();
/** LinkedIn(popup): dimiss premium */
document.querySelector("dialog>button").click();
/** Gmail: open jobs from other alerts */
const secondary_jobs = document.querySelectorAll(
    'div[role=listitem] table[align="center"]>tbody>tr>td>table>tbody>tr:nth-of-type(2)>td tr[style*=padding]>td>table>tbody>tr:nth-child(n+2):nth-child(-n+3)>td'
);
let s_counter = 0;
secondary_jobs.item(s_counter).getElementsByTagName("a").item(0).click();
s_counter++;
/** Gmail: sell all another jobs */
document.querySelector(
    'div[role=listitem] table[align="center"]>tbody>tr>td>table>tbody>tr:nth-of-type(2)>td tr[style*=padding]>td>table>tbody>tr:last-of-type>td a'
).click();
j_counter = 0;
document.querySelectorAll("[componentkey=SearchResultsMainContent] [role=button]").item(j_counter).click();
j_counter++;
/** LinkedIn(popup): easy application done */
document.querySelector('div[data-testid*="dialog-content"] button:last-of-type').click();