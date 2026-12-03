/**
 * Privacy and cookies policy and terms of use, shown in the app (Account →
 * Privacy and cookies policy, Terms) and on the website at /privacy and /terms.
 * The privacy and cookies policy is part of the terms: the terms page prints it
 * in full after the terms, and /privacy shows it on its own (the App Store and
 * Google need a standalone privacy URL). Written to match what the code does
 * today. Have a lawyer review before launch, and bump the date and
 * TERMS_VERSION whenever either changes.
 */
import { SITE_URL, SUPPORT_EMAIL } from './config';
import { CARPOOL_DISCLAIMER } from './rules';

export const LEGAL_UPDATED = 'December 2, 2026';
/** Saved on the account at sign-up (auth user metadata terms_version). */
export const TERMS_VERSION = '2026-12-02.3'; // .2: privacy and cookies policy is part of the terms. .3: contact email is team@lift2lift.net

/** The legal entity behind Lift2Lift. */
export const COMPANY_NAME = 'Lift2Lift LLC';

export type LegalSection = { heading: string; body: string[] };
export type LegalDoc = { title: string; intro: string; sections: LegalSection[] };

export const PRIVACY_POLICY: LegalDoc = {
  title: 'Privacy and cookies policy',
  intro: `Lift2Lift is run by ${COMPANY_NAME} ("Lift2Lift", "we", "us"). It helps college students share rides to Colorado ski areas. This policy explains what we collect, why, who we share it with, how to delete it, and what the website and app store on your device. It is part of our terms of use. Questions: ${SUPPORT_EMAIL}.`,
  sections: [
    {
      heading: 'The short version',
      body: [
        'We never sell, rent or trade your personal information, and we don\'t share it with advertisers or data brokers.',
        'We collect only what Lift2Lift needs to work, all of it listed below, and nothing else.',
        'No ads, no advertising or tracking cookies, no analytics trackers, and no following you across other apps or websites.',
        'You can delete your account, and the data that goes with it, at any time in the app.',
      ],
    },
    {
      heading: 'What we collect',
      body: [
        `Account: your name, your school (.edu) email address and a password (stored only as a secure hash by our database provider). If you choose "Continue with Google" on the website, Google shares your name, email address and Google profile picture with us instead, and there is no password. We use the name and email for your account and don't use the picture.`,
        'Profile: what you choose to add, such as gender, ski or snowboard, home mountain, year and major, hometown, bio, Instagram handle, quick answers and interests.',
        'Verification: to post rides or call shotgun you verify once. You add a photo of your driver\'s license and a selfie. Drivers also add a photo of their insurance card. See "Photos, ID and biometric data" below.',
        'Rides: rides you post or book, pickup and drop-off spots and times, the driving miles for each ride, contact details you give riders, check-ins, and ride chat messages.',
        'Address search: when you search for a pickup or drop-off address while posting a ride, what you type goes to Mapbox to find the place. Our server keeps the place\'s location for up to an hour to measure the driving miles for the gas cap, and deletes it, and any route you didn\'t use, within a day. Your phone never receives it. Rides keep only the place name and the miles.',
        'Community: reviews you write and receive, friends, people you block, and reports you send.',
        'Clubs: clubs you join or ask to join, club events you say you\'re going to, and, if you run a club, its name, description and photo.',
        'Device: a push notification token so we can send ride reminders, if you allow notifications.',
        'Club calendars: if you are a club admin and connect a Google Calendar, the calendar data described in "Club calendars and Google data" below. A pasted calendar link is covered there too.',
        'Drive times: if you allow it, the app uses your location to show live drive times, with traffic, to each mountain. It is rounded to about 1 km, sent through our server to Mapbox, and never stored. If you say no, you see typical drive times from Boulder instead.',
        'Technical logs: like any website, our hosting providers (Vercel and Supabase) keep request logs, including IP addresses, for a limited time to run and secure the service. We don\'t use them to track you.',
        'Apart from the address search and drive times above, we do not collect your location, contacts, browsing history or advertising identifiers.',
      ],
    },
    {
      heading: 'Photos, ID and biometric data',
      body: [
        'We send your license photo and selfie to Amazon Web Services (Textract and Rekognition), which reads the license (name, expiry date, age) and compares the two faces. This comparison creates a face scan, which Colorado law treats as biometric data. We ask for your consent before the check starts and record when you gave it.',
        'We keep only the result, the name on the license, and your selfie, which becomes your profile photo that other signed-in members can see. We do not store your license photo or the face scan, and we never use face data for anything other than this one check.',
        'Insurance card photos are read by Amazon Textract for the insurer name and expiry date. We keep those details, not the card photo.',
        'We never sell, rent or trade biometric data. Your profile photo is deleted when you delete your account or verify again with a new selfie.',
      ],
    },
    {
      heading: 'Club calendars and Google data (club admins)',
      body: [
        'Club admins can connect a Google Calendar so the club\'s events appear on its Lift2Lift page. This is optional, and only admins who choose "Connect Google Calendar" and sign in with Google are affected.',
        'What we access, read-only: the list of calendars on your Google account (names and IDs), so you can pick the club calendar; the events on the one calendar you pick (title, description, location, start and end time, and whether it repeats or was cancelled), from one day ago to 180 days ahead; and your Google account email address, so other admins can see which account is connected. We never create, change or delete anything in your Google account, and we never read any calendar except the one you pick.',
        'How we use it: the events on the calendar you pick are copied into your club\'s events, where members of your club can see them, say they\'re going and offer rides. The calendar list is shown only to you while you pick. That is the only use.',
        'How we store it: Google gives us an access key (a refresh token) so we can check the calendar for changes about every 15 minutes. It is stored encrypted, is used only by our servers, and is never shown to anyone, including other admins.',
        'Sharing: we do not sell Google user data, use it for advertising, or use it to train AI or machine learning models. We do not share it with anyone except our service providers (Supabase, which hosts our database), as needed to run this feature. People do not read it, except to fix a problem you ask us about, for security, or when the law requires it.',
        'Disconnecting and deletion: tap Disconnect on the club calendar card, or remove Lift2Lift at myaccount.google.com/permissions. When the calendar is disconnected (also automatically if you stop being an admin, leave the club or delete your account), we delete the access key, revoke it at Google when we can, and remove the copied events that haven\'t started yet. Events already under way are cancelled, and past events stay in the club\'s history.',
        'Calendar links: instead of signing in with Google, an admin can paste a calendar\'s sharing link (Google, Outlook or iCloud). We keep the link, which only that club\'s admins can see, read the calendar through it on the same schedule, and copy its events the same way. Removing the link removes the copied events the same way as disconnecting.',
        'Lift2Lift\'s use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy (developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.',
      ],
    },
    {
      heading: 'How we use it',
      body: [
        `To run Lift2Lift: confirm you're a college student, add you to your school's community if it has one, show rides, book seats, send ride reminders, run ride chat, and show profiles and reviews.`,
        'To keep people safe: verify drivers, enforce Colorado carpool rules, filter abusive language, and review reports.',
        'We do not sell, rent or trade your data, share it for targeted advertising, or give it to data brokers. We do not show ads, track you across other apps or websites, or use your data to train AI models.',
      ],
    },
    {
      heading: 'Who can see what',
      body: [
        'Other signed-in members see your profile, photo, rides, reviews and friends. A driver\'s phone number or handle is shown only to riders the driver confirmed. Ride chat is visible only to the driver and riders on that ride.',
        'People you block can\'t see your rides, profile, messages or reviews, and you can\'t see theirs.',
      ],
    },
    {
      heading: 'Service providers',
      body: [
        'Supabase (database, sign-in, file storage), Amazon Web Services (license, selfie and insurance checks), Expo and Apple (push notifications), Vercel (website hosting), Mapbox (address search, driving miles and drive times), Open-Meteo (snow forecasts: your device asks it for mountain forecasts directly, so it sees your IP address but nothing about who you are), and Google (the Calendar API, only for clubs whose admin connects a Google Calendar). They process data only to provide their service to us.',
        'We share information with law enforcement only when the law requires it or someone\'s safety is at risk.',
      ],
    },
    {
      heading: 'Cookies and storage on your device',
      body: [
        'Lift2Lift does not use cookies or anything like them to track you, show you ads, or measure you with analytics, and we don\'t use any third-party advertising or analytics tools. Our website does not set cookies of its own.',
        'The website saves a few things in your browser\'s storage because it needs them to work, and the iPhone app saves the same things on your phone: your sign-in, so you stay signed in (kept by Supabase, our sign-in provider); that you acknowledged the Colorado carpool notice; the ski pass you picked as a filter; and a club invite you opened before signing in, so you can join right after. The website also remembers, until you close the tab, that you\'ve seen the opening animation.',
        'None of this is shared with anyone or used for anything else. Because it is all needed for the site to work, there is no cookie banner. Clearing your browser\'s data for the site signs you out and resets these choices.',
        'If you continue with Google, or a club admin connects a Google Calendar, you sign in on Google\'s own site, where Google sets its own cookies under Google\'s privacy and cookie policies.',
        'Global Privacy Control and Do Not Track: we don\'t sell data or do targeted advertising, so there is nothing to opt out of. If your browser sends either signal, we treat it as an opt-out anyway.',
        'If we ever want to add analytics or any cookie the site doesn\'t need to work, we will update this policy first and ask for your permission before using it.',
      ],
    },
    {
      heading: 'How long we keep it',
      body: [
        'We keep your account data while your account is open. When you delete your account we delete your profile, photos, rides, seats, messages, reviews, friends, blocks, devices and verification results, and disconnect any Google Calendar you connected.',
        'A connected Google Calendar\'s access key is kept only until it is disconnected. Copied club events stay with the club as described above.',
        'Reports you sent are kept, without your name, for up to two years so we can act on repeat abuse.',
      ],
    },
    {
      heading: 'Deleting your account',
      body: [
        'In the app go to Account → Delete account. Deletion is immediate and permanent. You can also email us to ask.',
      ],
    },
    {
      heading: 'Your rights',
      body: [
        `Colorado residents (and everyone else) can ask what we hold about them, ask us to correct or delete it, and ask for a copy. Email ${SUPPORT_EMAIL}. We'll answer within 45 days.`,
        'We do not sell personal data or use it for targeted advertising or profiling, so there is nothing to opt out of. If that ever changed, we would give you a way to opt out first.',
        'If a security incident affects your data, we will notify you and the Colorado Attorney General as the law requires.',
      ],
    },
    {
      heading: 'Age',
      body: ['Lift2Lift is for college students 18 and older. We don\'t knowingly collect data from anyone under 18.'],
    },
    {
      heading: 'Changes',
      body: [`We'll post changes here and in the app, with a new date. Last updated ${LEGAL_UPDATED}. ${SITE_URL}/privacy`],
    },
  ],
};

export const TERMS: LegalDoc = {
  title: 'Terms of use and community guidelines',
  intro: `These terms are an agreement between you and ${COMPANY_NAME} ("Lift2Lift", "we", "us"). They include our privacy and cookies policy, printed in full below. By creating an account you agree to them. If you don't agree, don't use Lift2Lift. Questions: ${SUPPORT_EMAIL}.`,
  sections: [
    {
      heading: 'Who can use Lift2Lift',
      body: [
        `You must be at least 18, a current college student with a working .edu email, and use your real name and your own photo. One account per person.`,
      ],
    },
    {
      heading: 'What Lift2Lift is',
      body: [
        CARPOOL_DISCLAIMER,
        'Lift2Lift is a place for students to find each other. We are not a transportation company, we do not employ drivers, and we do not provide rides. Drivers and riders arrange and take trips at their own risk.',
      ],
    },
    {
      heading: 'Drivers',
      body: [
        'You must hold a valid driver\'s license and the auto insurance Colorado requires, drive a safe and legal vehicle, and follow traffic laws and conditions (including traction laws on I-70).',
        'Gas money may only cover your costs: one equal share per rider, no more than the cap the app shows. No profit, tips or extra fees.',
      ],
    },
    {
      heading: 'Zero tolerance for abuse',
      body: [
        'There is no tolerance for objectionable content or abusive users. Don\'t post or send anything that harasses, bullies, threatens or demeans anyone; hate speech or slurs; sexual content or unwanted advances; spam or scams; or anything illegal.',
        'Don\'t impersonate anyone, share someone else\'s contact details, or use Lift2Lift for anything other than sharing ski rides.',
        'Messages, reviews and profiles that contain banned words are blocked automatically.',
      ],
    },
    {
      heading: 'Reporting and blocking',
      body: [
        'You can report any profile, chat message or review, and block anyone. Blocking hides each of you from the other and stops you from booking a ride together.',
        'We review every report within 24 hours. We remove content that breaks these terms and suspend or delete the accounts that posted it.',
      ],
    },
    {
      heading: 'Club calendars',
      body: [
        'Club admins can connect a calendar (by Google sign-in or by pasting a calendar link) so its events show on the club\'s page. Only connect a calendar you are allowed to share with the club. Everything on it, within the next 180 days, will be visible to the club\'s members.',
        'Events copied from a calendar can only be changed in that calendar. Lift2Lift reads it; it never writes to it. Your use of Google Calendar is also covered by Google\'s own terms.',
        'You can disconnect at any time from the club calendar card. If you stop being an admin, leave the club or delete your account, a Google Calendar you connected is disconnected automatically.',
      ],
    },
    {
      heading: 'Your content',
      body: [
        'You own what you post. You give Lift2Lift permission to show it to other members to run the service. You are responsible for what you post.',
      ],
    },
    {
      heading: 'Privacy and cookies',
      body: [
        `Our privacy and cookies policy is part of these terms. It explains what we collect, why, who we share it with, how to delete it, and what the website and app store on your device. In short: we collect only what Lift2Lift needs to work, we never sell your data, and we use no advertising, analytics or tracking cookies. It is printed in full below and at ${SITE_URL}/privacy.`,
        `In short: ${COMPANY_NAME} never sells your personal information, collects only what Lift2Lift needs to work, and uses no advertising or tracking cookies. By using Lift2Lift you agree to the storage it needs to work, such as keeping you signed in.`,
      ],
    },
    {
      heading: 'Ending your account',
      body: [
        'You can delete your account any time in Account → Delete account. We may suspend or delete accounts that break these terms, put others at risk, or are no longer tied to a student email.',
      ],
    },
    {
      heading: 'No warranty, limited liability',
      body: [
        `Lift2Lift is provided "as is". Forecasts, drive times and mileage are estimates. To the extent the law allows, ${COMPANY_NAME} and its owners, managers, employees and team are not liable for any trip, accident, injury, loss or dispute between members, and our total liability is limited to $50.`,
      ],
    },
    {
      heading: 'Apple',
      body: [
        `If you use the iPhone app: these terms are between you and ${COMPANY_NAME}, not Apple. Apple has no duty to provide support or maintenance and is not responsible for claims about the app. Apple and its subsidiaries are third-party beneficiaries of these terms and may enforce them.`,
      ],
    },
    {
      heading: 'Law',
      body: [`These terms are governed by Colorado law. Last updated ${LEGAL_UPDATED}. ${SITE_URL}/terms`],
    },
  ],
};
