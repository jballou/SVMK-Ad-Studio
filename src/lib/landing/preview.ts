/**
 * A screenshot of a landing page. SurveyMonkey's pages refuse to be framed by other sites, so the preview is a picture taken
 * by a screenshot service (thum.io), which is sent the page's public URL. Swap this one function to change service.
 */
/** `fullpage` must come before `crop`, or the crop is ignored. The service renders the page 1200px wide and `crop` is a height in those pixels, so the picture is always the page's full width. */
export const LP_VIEW = 1200;
/** How much of the page to keep from the top of the page, in page pixels. */
export const LP_CROP = 1400;
/** The site's nav bar, which the preview hides, in page pixels. */
export const LP_NAV = 64;
export const lpScreenshot = (url: string, width = 800) => `https://image.thum.io/get/width/${width}/fullpage/crop/${LP_CROP}/noanimate/${url}`;
