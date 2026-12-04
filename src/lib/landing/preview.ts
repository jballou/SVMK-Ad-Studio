/**
 * A screenshot of a landing page. SurveyMonkey's pages refuse to be framed by other sites, so the preview is a picture taken
 * by a screenshot service (thum.io), which is sent the page's public URL. Swap this one function to change service.
 */
export const lpScreenshot = (url: string, width = 800, crop = 1000) => `https://image.thum.io/get/width/${width}/crop/${crop}/noanimate/${url}`;
