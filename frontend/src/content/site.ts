/**
 * Single source of truth for site identity, owner facts, links, license mode
 * and public legal copy. Every legal page renders from this file; no other
 * module hardcodes an owner name, email, year, URL or license statement.
 *
 * Values containing an owner-placeholder marker are deliberate drafting
 * placeholders. They are listed in docs/owner-review.md and are checked by
 * `npm run check:placeholders` (warning in normal builds, failing in
 * `npm run build:release`). The marker token is written in owner-review.md so
 * that this file itself stays clean once the real values are supplied.
 */

export interface LegalSection {
  heading: string;
  paragraphs: string[];
}

const OWNER_NAME = "Hariom Raj Chauhan";
const OWNER_EMAIL = "[OWNER_EMAIL]";
const OWNER_AFFILIATION =
  "independent student project, not affiliated with any university, campus or organization";
const GOVERNING_LAW = "Laws of Nepal [OWNER: confirm governing law with a lawyer]";
const LOG_RETENTION = "[OWNER: confirm server log retention in days]";
const COPYRIGHT_YEAR = new Date().getFullYear();
const ALL_RIGHTS_STATEMENT = `All rights reserved. Copyright (c) ${COPYRIGHT_YEAR} ${OWNER_NAME}. No permission is granted to copy, modify, distribute or reuse the site's original source, text, design or brand assets, except as permitted by law. Third-party components remain under their own licenses, listed in the Third-Party Notices.`;

export const site = {
  name: "Numerical Methods Solver",
  shortName: "NMS",
  /** Canonical production origin, verified from README.md and .env.example. */
  url: "https://nms.hariomchauhan.com.np",
  repoUrl: "https://github.com/HariomRajChauhan/Numerical-Methods-Solver",
  apiUrl: "https://numerical-methods-solver-api.onrender.com",
  year: COPYRIGHT_YEAR,
  /** Keep in sync with package.json version and backend/pyproject.toml version. */
  version: "0.1.0",
  /** Date this configuration was last reviewed against repository evidence. */
  buildDate: "2026-11-19",

  owner: {
    name: OWNER_NAME,
    bio: "Hariom Raj Chauhan is a Computer Engineering student from Nepal who builds developer tools and teaches programming in Nepali on YouTube.",
    email: OWNER_EMAIL,
    affiliation: OWNER_AFFILIATION,
    governingLaw: GOVERNING_LAW,
    logRetention: LOG_RETENTION,
  },

  license: {
    mode: "all-rights-reserved",
    statement: ALL_RIGHTS_STATEMENT,
    noticeTextPath: "/THIRD_PARTY_NOTICES.txt",
    noticeJsonPath: "/third-party-notices.json",
  },

  links: {
    home: "/",
    chapters: "/#chapters",
    about: "/about",
    /** Reserved for the frontend documentation hub; not implemented yet. */
    docs: "/docs",
    legal: {
      licenses: "/legal/licenses",
      terms: "/legal/terms",
      privacy: "/legal/privacy",
      disclaimer: "/legal/disclaimer",
    },
  },

  /** Exactly the localStorage keys written by application code (Phase A §A6). */
  storageKeys: [
    "nms.keypad.open",
    "nms.keypad.numeric.open",
    "nms.workspace.input-width",
    "nms-sidebar",
    "nms-theme",
    "nms-display-size",
  ],

  legal: {
    licenses: {
      title: "Licenses and third-party notices",
      intro: [
        "The original source, prose, design and brand assets of this site are all rights reserved by the owner named below. That statement does not apply to the third-party components listed here: those remain under their own licenses.",
        "The browser bundle of this site contains a subset of the installed npm packages. The notices below were generated from the build's bundle inventory, so components that are installed but not shipped are not listed as shipped. Backend runtime components are listed separately because they run on the server rather than in the browser bundle.",
        "A plain-text copy of these notices is available at /THIRD_PARTY_NOTICES.txt.",
      ],
    },
    terms: {
      title: "Terms of Use",
      sections: [
        {
          heading: "Using the solver",
          paragraphs: [
            "This site is provided as an educational revision aid. You may open it, enter problems and download the generated results for your own study. No account is created and no registration is required.",
            "You are responsible for checking every result against the assumptions of the method and against your course material. Automated output is not a substitute for your own work.",
          ],
        },
        {
          heading: "Intellectual property",
          paragraphs: [
            ALL_RIGHTS_STATEMENT,
            "The third-party libraries, fonts and data sources used by the site keep their own license terms; see the Licenses and third-party notices page.",
          ],
        },
        {
          heading: "Acceptable use",
          paragraphs: [
            "Do not use the service to overload it, bypass the published rate limits, or submit content you are not allowed to submit. Requests are rate limited and solver execution time and input sizes are capped.",
          ],
        },
        {
          heading: "Availability and liability",
          paragraphs: [
            "The service is offered as is, without a guarantee of uninterrupted availability or of fitness for any particular purpose. The backend may be temporarily unavailable while its host wakes from inactivity.",
            "To the extent permitted by law, the owner is not liable for decisions made solely from generated results. This page is a drafting aid and is not legal advice.",
          ],
        },
        {
          heading: "Governing law and contact",
          paragraphs: [
            `Governing law: ${GOVERNING_LAW}.`,
            `Questions about these terms can be sent to ${OWNER_EMAIL}.`,
          ],
        },
      ] satisfies LegalSection[],
    },
    privacy: {
      title: "Privacy Policy",
      sections: [
        {
          heading: "What leaves your browser",
          paragraphs: [
            "Solving a problem sends the expression, numbers, vectors, matrices or table values you entered to the backend API, together with the method identifier. Those values are used to compute the response and the optional PDF/CSV report. The site has no accounts, no user IDs and no email collection in its code.",
            "Shared links carry inputs in the URL query string. Because a URL is sent as part of an HTTP request line, it may be recorded by servers or proxies on the path.",
          ],
        },
        {
          heading: "What is stored in your browser",
          paragraphs: [
            "Your choices are kept in localStorage. The keys are: nms.keypad.open and nms.keypad.numeric.open (keypad visibility), nms.workspace.input-width (divider position), nms-sidebar (sidebar layout, recent and favourite methods), nms-theme (theme choice) and nms-display-size (text size). No sessionStorage, IndexedDB or cookies are written by the application code.",
            "A copy of the site is kept in the browser's cache storage, so that pages open without internet: the page, its scripts, styles and fonts, and the chapters and methods with their theory. Its names begin with nms-app- and nms-data-. It never contains your problems, your answers or the address of a page you opened.",
            "You can remove all of this with the button below. This does not delete server or proxy logs outside this browser.",
          ],
        },
        {
          heading: "Logging and hosting",
          paragraphs: [
            "The application logs only the HTTP method and path of unhandled errors; it does not log request bodies or inputs. Rate-limit counters are kept in backend process memory and disappear on restart.",
            `Server access logs: the repository does not set a custom log format or disable access logging, and the production host configuration is outside this repository. Retention is ${LOG_RETENTION}. Query strings and IP addresses may be present in access logs.`,
            "This repository's README describes a Cloudflare Workers frontend and a Render backend. Those hosts may keep their own access, WAF and platform logs; their retention is outside this repository's control.",
          ],
        },
        {
          heading: "Third parties",
          paragraphs: [
            "There are no analytics scripts, trackers, advertising pixels, third-party cookies or remote font hosts in the application. All fonts and scripts are served from the same origin as the site. See the Licenses page for the components that ship with the site.",
          ],
        },
        {
          heading: "Contact and choices",
          paragraphs: [
            `Privacy questions can be sent to ${OWNER_EMAIL}.`,
          ],
        },
      ] satisfies LegalSection[],
    },
    disclaimer: {
      title: "Disclaimer",
      sections: [
        {
          heading: "Educational use only",
          paragraphs: [
            "This site is a study companion for numerical methods. It shows computed answers, working steps, tables and graphs so you can check your understanding. It is not an examiner, a graded solution service or professional engineering advice.",
            "Numerical methods can fail or lose accuracy when their assumptions are not met. Always check the method's convergence conditions, rounding and units before relying on a result.",
          ],
        },
        {
          heading: "Independence and course naming",
          paragraphs: [
            `This is an ${OWNER_AFFILIATION}.`,
            "References to ENSH 252 and IOE / Tribhuvan University describe the topic coverage of the syllabus; they do not imply endorsement or affiliation. Confirm this wording before publication.",
          ],
        },
        {
          heading: "Availability of methods",
          paragraphs: [
            "Every method in the catalogue can currently be solved. If a method is later added or withdrawn and is marked coming soon, its theory and pseudocode can still be read, but it cannot be solved until it is available.",
          ],
        },
        {
          heading: "No warranty",
          paragraphs: [
            "The site and its generated outputs are provided as is, without warranties of accuracy or completeness, to the extent permitted by law. This page is a drafting aid and is not legal advice.",
          ],
        },
      ] satisfies LegalSection[],
    },
  },
} as const;

export type SiteConfig = typeof site;
