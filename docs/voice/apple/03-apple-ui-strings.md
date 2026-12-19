# Apple's own interface strings: evidence file

Collected 2026-12-19. Every string below was seen today unless marked UNVERIFIED. Strings are quoted exactly, including curly quotes (’ “ ”), the ellipsis character (…) and odd capitalization. `%@`, `%d` and `%lld` are Apple's placeholders.

## Sources opened today

| Code | Source | What it gave |
|---|---|---|
| L-iOS | applelocalization.com read-only JSON API, iOS 27.0.1 (build 24A446), `locale=en` / `l=English`. Searched by phrase, by bundle and by key prefix (about 90 targeted queries, no bulk crawl). Raw JSON saved in `raw-ui/`. | Exact shipped `.loctable` values: alerts, empty states, plurals, accessibility labels, notifications |
| L-mac | Same API, macOS 27 | Tooltips (Mail.app `…ToolTip` keys), menu items with ellipses |
| SW-doc | support.apple.com/guide/schoolwork-student (welcome/ios) and /guide/schoolwork-teacher (review-assessments, review-assignment-work, about-classes, view-assignments), through web search excerpts | Schoolwork list names, states, verbs |
| iC-doc | support.apple.com/guide/icloud (recover-deleted-files, mark-a-reminder-as-completed, restore-your-reminders, sign-in-and-use-icloudcom) | iCloud.com web app button names |
| KB | support.apple.com/en-us/102562, 111760, 102422, 102413, 108093, 118446, 102556 | Quoted alerts, plus the support site's own feedback widget |
| WEB | www.apple.com/iphone/ (curl, link and button text pulled out) | apple.com capitalization |

What did not work: the support.apple.com `/guide/schoolwork-student/…/web` and `/ipados` URLs returned the "can’t be found" page. Schoolwork, Classroom and iCloud.com are JavaScript apps or separate App Store downloads, so their own strings are not in the iOS 27 corpus. ClassKit.framework (the system half of Schoolwork) is. iCloud.com and account.apple.com are JavaScript single-page apps, so curl gets no interface text; they are covered through the iCloud User Guide instead. On macOS, Interface Builder tooltips stored under the `Base` locale did not show with `locale=en`; Mail's code-defined tooltips did.

Recalled and not found today (UNVERIFIED): "You’re all caught up", "No Mail" as a mailbox empty state, "Was this helpful?" inside an app, "Show or hide the sidebar", "Compose a new message" (tooltip). None of these matched in the iOS 27 or macOS 27 English corpus.

---

## 1. Empty states

| String | App / component | Source |
|---|---|---|
| No Reminders | RemindersUICore | L-iOS |
| No Reminders Due | RemindersUICore | L-iOS |
| No Items Due Today | RemindersUICore | L-iOS |
| All Reminders Completed | RemindersUICore | L-iOS |
| All Items Completed | RemindersUICore | L-iOS |
| All Completed | RemindersUICore (`ALL_COMPLETED_FOR_EMPTY_LIST`) | L-iOS |
| No Groups Available | RemindersUICore | L-iOS |
| No Notes | MobileNotes | L-iOS |
| No Events | EventKitUI | L-iOS |
| No Upcoming Events | CalendarWidget | L-iOS |
| No upcoming events | CalendarWidget (second variant) | L-iOS |
| No events today / No events tomorrow | VoiceOver, watch faces | L-iOS |
| No Results | Phone (Recents search), Shazam, Podcasts | L-iOS |
| There were no results for “%@”. | Phone, second line under "No Results" | L-iOS |
| No results in recent episodes | Podcasts | L-iOS |
| No Events Found | Shazam Events | L-iOS |
| No Upcoming Events Near You | Shazam Events | L-iOS |
| Nothing scheduled | Fitness schedule | L-iOS |
| No Items | AssistiveTouch, Game Center | L-iOS |
| No items found | Spotlight (VoiceOver) | L-iOS |
| No Mail Accounts | MessageUI | L-iOS |
| You’re Offline | Podcasts, offline search title | L-iOS |
| Not Signed In | People widget | L-iOS |

Pattern:
- The title is "No" plus a plural noun in title case ("No Reminders", "No Events", "No Results"). It names what is missing and stops. No "yet", no exclamation mark, no apology.
- A qualifier goes after the noun: "No Reminders Due", "No Items Due Today", "No Upcoming Events Near You".
- Apple says "everything is done" with "All … Completed": "All Reminders Completed", "All Items Completed", "All Completed". The tone is level and factual, with no celebration. (The one celebratory line is in Schoolwork's progress banner: "Great Job! You finished “%@” from %@." See §12.)
- A second line, where there is one, is a whole sentence ending in a period that names the query: "There were no results for “%@”."
- Widgets and VoiceOver often use sentence case for the same idea ("No upcoming events", "No events today"). Screen titles use title case.

## 2. Destructive confirmations and other alerts

| String | App | Source |
|---|---|---|
| Delete Reminder? | Reminders, alert title | L-iOS |
| Delete Reminders? / Delete All? / Delete Section? | Reminders | L-iOS |
| Delete list “%@”? / Delete shared list “%@”? | Reminders | L-iOS |
| Delete Smart List “%@”? / Delete the template “%@”? | Reminders | L-iOS |
| Delete Reminder and Subtasks? | Reminders | L-iOS |
| This reminder and its subtasks will be deleted. This action can’t be undone. | Reminders, message | L-iOS |
| All reminders and subtasks will be deleted. This action can’t be undone. | Reminders | L-iOS |
| This will also delete all reminders in these sections, including completed. | Reminders | L-iOS |
| 1 completed reminder will be deleted from this list. This can’t be undone. / %d completed reminders will be deleted from this list. … | Reminders, plural | L-iOS |
| Clear completed reminders? | Reminders | L-iOS |
| Clear Completed Reminders | Reminders, button | L-iOS |
| Are you sure you want to delete this reminder? This is a repeating reminder. | Reminders | L-iOS |
| Are you sure you want to discard your changes? | Reminders | L-iOS |
| These %d reminders will be deleted. This action can’t be undone. | Reminders, Recently Deleted | L-iOS |
| Delete Entry? | Journal | L-iOS |
| This entry will be permanently deleted. This action can’t be undone. | Journal | L-iOS |
| All entries in Recently Deleted will be permanently deleted. This action can’t be undone. | Journal | L-iOS |
| These voicemails will be deleted from all your devices. This action cannot be undone. | Phone | L-iOS |
| All recent calls will be deleted from all your devices. | Phone | L-iOS |
| This image will be deleted from all your devices. | Image Playground | L-iOS |
| Are you sure you want to erase all content and settings? This cannot be undone. | Device recovery | L-iOS |
| This will delete all media and data, and reset all settings. | Settings › Transfer or Reset | L-iOS |
| Resetting VoiceOver settings will restore all settings to their default. This action cannot be undone. | Accessibility settings | L-iOS |
| Are you sure? This action cannot be undone. | Game Center, remove friends | L-iOS |
| Are you sure you want to sign out? | SIM setup | L-iOS |
| Sign Out of %@ Account? | ChatGPT extension | L-iOS |
| An account is needed to use %1$@. Signing out will turn off %2$@ Extension. | ChatGPT extension | L-iOS |
| Are you sure you want to turn off %@? | ChatGPT extension | L-iOS |
| If you turn off %@, Siri and other features will not be able to use it to answer your requests. If you want to use it in the future, you’ll need to set it up again. | ChatGPT extension | L-iOS |
| Sign Out and Turn Off | ChatGPT extension, button | L-iOS |
| Don’t Save | Mail compose, Journal, Image Playground | L-iOS |
| Remove from Home Screen | App deletion sheet | L-iOS |
| Delete the selected mailboxes? | Mail (Mac) | L-mac |

Pattern:
- The title is a question built from the verb and the object, in title case: "Delete Reminder?", "Delete Entry?". When it names a user's item it switches to sentence case and quotes the name: "Delete list “%@”?".
- The message says what will happen, in the future passive: "This entry will be permanently deleted." Then the irreversibility sentence follows by itself.
- The irreversibility sentence comes in four forms: "This action can’t be undone." (Reminders, Journal; the current house form), "This action cannot be undone." (older and system areas), "This can’t be undone." (shortest; plural count messages), "This cannot be undone." (recovery). There is no "permanently and irreversibly" and no warning symbol in the text.
- Scope is stated when it is wider than the screen: "from all your devices", "including completed".
- The button repeats the verb ("Delete", "Delete %d Reminders", "Clear Completed Reminders", "Sign Out and Turn Off"). It is never "Yes" or "OK". The other button is "Cancel". A choice to discard is "Don’t Save".
- "Are you sure you want to …?" still ships, mainly for discard and repeating-item cases. The newer apps lead with the outcome instead.

## 3. Errors and connection trouble

| String | App | Source |
|---|---|---|
| Cannot Connect to App Store | App Store, StoreKit | L-iOS |
| Cannot Get Mail | Mail | L-iOS |
| Cannot Connect to Voicemail / Cannot Connect to AirTag | Phone, Find My | L-iOS |
| Couldn’t Connect | iCloud Drive, sharing | L-iOS |
| %@ couldn’t connect to iCloud. There may be a problem with the server or network. Please try again later. | iCloud Drive | L-iOS |
| Your device couldn’t connect to the server. There may be a problem with the server or network. | Files | L-iOS |
| Couldn’t Load Content\nTap to retry. / Couldn’t Load | News | L-iOS |
| Couldn’t Share List | Reminders | L-iOS |
| Can’t Open Template | Reminders | L-iOS |
| The template can’t be opened right now. Check your internet connection and try again. | Reminders | L-iOS |
| Can’t Delete Template / Can’t Stop Sharing / Can’t Pin List / Can’t Show List | Reminders | L-iOS |
| Reminders couldn’t remove the shared copy from iCloud. Please try again later. | Reminders | L-iOS |
| Can’t Mark as Completed — Reminders in a template can’t be marked as completed. | Reminders, title + message | L-iOS |
| Unable to Connect | AirPlay, Diagnostics | L-iOS |
| Unable to Sign In | ChatGPT extension | L-iOS |
| There was a problem signing in to your account. | ChatGPT extension | L-iOS |
| Safari can’t open the page because your iPhone is not connected to the internet. | Safari | L-iOS |
| Your task can’t be completed because your iPhone is not connected to the internet. | Siri | L-iOS |
| The app required to open this is not installed on your iPad, and the App Store couldn’t be opened because you’re offline. | CloudKit | L-iOS |
| You’re Offline | Podcasts | L-iOS |
| You’re offline. To send your message, try these solutions: | Support app | L-iOS |
| Verification Failed | Settings, Setup, Podcasts | L-iOS |
| Verification Failed: An unknown error occurred | iCloud for Windows (quoted) | KB 111760 |
| Session expired / Session Expired / Login Session Expired | ChatGPT extension, Setup, Feedback | L-iOS |
| iCloud not signed in / Apple Account not signed in | Sharing, Watch setup | L-iOS |
| An error occurred while using Writing Tools. | Writing Tools | L-iOS |
| To use all Writing Tools capabilities, connect to the internet. | Writing Tools | L-iOS |
| %@ isn’t available in this region. | ChatGPT extension | L-iOS |
| Apple Intelligence is not available for your device or region. | ChatGPT extension | L-iOS |
| The service is currently unavailable. Try again later. | Car keys | L-iOS |
| Try Again (button) | many | L-iOS |
| This message could not be sent. It will remain in your Outbox until it can be sent. | Mail (Mac), quoted | KB 102562 |

Pattern:
- Four verbs are in use. "Can’t" is the current house form for titles and sentences (Reminders, Safari, Siri). "Couldn’t" is for an attempt that just failed ("Couldn’t Connect", "Reminders couldn’t remove…"). "Cannot" survives in long-standing titles ("Cannot Connect to App Store", "Cannot Get Mail"). "Unable to" appears in older or hardware flows ("Unable to Connect", "Unable to Sign In").
- Titles are short, in title case, with no period: "Can’t {Verb} {Thing}" or "Couldn’t {Verb}".
- The message has two sentences. The first gives the cause, usually naming the app or the device as subject ("Reminders couldn’t…", "Safari can’t open the page because your iPhone is not connected to the internet."). The second tells you what to do ("Check your internet connection and try again." / "Try again later." / "Please try again later.").
- "Please" survives only in "Please try again later." Newer strings drop it ("Try again later.").
- The cause is stated plainly as possibility, not blame: "There may be a problem with the server or network."
- The retry button is "Try Again" (title case). In feeds the inline retry is "Tap to retry."
- "Offline" is said directly: "You’re Offline" (title) or "you’re offline" (in a sentence).

## 4. Status, stale data and relative time

| String | App | Source |
|---|---|---|
| Checking for Mail… | Mail | L-iOS |
| Updated Just Now | Mail, News, Watch sync | L-iOS |
| Updated just now | Podcasts | L-iOS |
| Updated %@ | Podcasts, Safety Check | L-iOS |
| Updated %@ at %@ | Podcasts | L-iOS |
| Last updated %@ / Last Updated on %@ | Podcasts (iPhone / iPad) | L-iOS |
| Last updated: %@ / Last Updated: %@ | Settings / Health (VoiceOver) | L-iOS |
| Downloading %1$@ of %2$@ / Downloading %lld of %lld | Mail | L-iOS |
| Connecting… | Accessory setup, Diagnostics, car keys | L-iOS |
| Loading… | Photos, Feedback, Media | L-iOS |
| Signing In… / Signing Out… | ChatGPT extension | L-iOS |
| Summarizing | Live Captions | L-iOS |
| %d min ago / %d mins ago | Podcasts | L-iOS |
| %dm ago | Podcasts, compact | L-iOS |
| Last unlock: 20 min ago | Safety Check | L-iOS |
| Today at %@ / Yesterday at %@ | Settings, Wallet, Home | L-iOS |
| Today, %@ | Calendar (Mac) | L-mac |
| in %@ | Calendar VoiceOver, upcoming event | L-iOS |
| %@ starts in %@ | Siri Suggestions | L-iOS |
| Now | Calendar VoiceOver | L-iOS |
| Today / Tomorrow / Yesterday | Reminders quick bar | L-iOS |
| Overdue / Past Due | Reminders, section names (regional variants) | L-iOS |
| %@ Overdue / %d Overdue | Reminders widget, complication | L-iOS |
| %@ Reminder Overdue / %@ Reminders Overdue | Reminders complication | L-iOS |
| %d task due today / %d tasks due today | Home Screen badge (VoiceOver) | L-iOS |
| Show all-day reminders as overdue | Reminders setting | L-iOS |
| Make Due Today / Make Due Tomorrow / Mark All Overdue to Today | Reminders actions | L-iOS |
| Remind Me Tomorrow | Reminders | L-iOS |

Pattern:
- Progress lines are a present participle plus "…": "Checking for Mail…", "Connecting…", "Loading…", "Signing In…". The capitalization follows the object ("Checking for Mail…").
- The stale-data line is "Updated" plus a relative time. Mail uses "Updated Just Now" in title case; Podcasts uses sentence case. "Last updated" appears where an absolute date follows.
- Relative time words are "Today", "Tomorrow" and "Yesterday" with "at {time}". Minutes are "%d min ago" and, compact, "%dm ago". The future is "in %@".
- Due states are single words. "Overdue" (US English) and "Past Due" are the regional variants of one key. Counts read "{n} Overdue". Due-today is said as "due today" inside a sentence ("3 tasks due today").

## 5. Buttons and links that recur

| String | App | Source |
|---|---|---|
| Done / Cancel / Continue / Next / Back / OK | everywhere (ChatGPT extension set shown) | L-iOS |
| Not Now | in-app review, AirDrop, ChatGPT extension, Reminders | L-iOS |
| Dismiss | ChatGPT extension | L-iOS |
| Try Again | many | L-iOS |
| Learn More / Learn More… / Learn more… / Learn more about tags… | Reminders (all four ship) | L-iOS |
| See All | Phone | L-iOS |
| Show Less | Diagnostics, Business | L-iOS |
| Show Completed | Reminders (iOS, Mac, iCloud.com) | L-iOS, L-mac, iC-doc |
| Set Up / Set Up… / Set Up Later / Set Up %@ | ChatGPT extension, Writing Tools | L-iOS |
| Turn On / Turn Off / Turn On %@ | ChatGPT extension, settings | L-iOS |
| Manage / Manage… (Mac) / Manage Subscription | ChatGPT extension | L-iOS |
| Manage in Settings | Wallet What’s New | L-iOS |
| Open System Settings | ClassKit | L-iOS |
| Open in %@ | Quick Look, Journal | L-iOS |
| Copy Link | Podcasts, Maps | L-iOS |
| Export as PDF… | Mail, Preview, TextEdit (Mac) | L-mac |
| Export Browsing Data / Export to Files / Export to “%@” | Safari | L-iOS |
| Undo / Undo %@ / Undo All / Undo Send Delay | Foundation, Screenshots, Mail | L-iOS |
| Mark as Completed / Mark as Incomplete | Reminders, Calendar | L-iOS |
| Restore Files / Recover All / Select All | iCloud.com Data Recovery | iC-doc |
| Mark Done | Schoolwork (student) | SW-doc |
| Learn more / Buy / Shop iPhone / Compare all models | apple.com | WEB |

Pattern:
- In native apps a button is a verb or verb phrase in title case: "Set Up Later", "Show Completed", "Turn On". The object is kept when the verb alone would be unclear ("Clear Completed Reminders").
- The ellipsis means "more input follows" and is mostly a Mac habit: "Sign In…", "Manage…" and "Set Up…" appear only on the Mac or in menus. iOS drops it.
- To decline without refusing for good, the button is "Not Now"; "Set Up Later" also appears. Apple does not write "No thanks", "Maybe later" or "Skip for now". The one skip is "Skip and Enable %@".
- apple.com uses sentence case for actions ("Learn more", "Shop gifts", "Compare all models").

## 6. Settings rows, footers and privacy text

| String | Setting | Source |
|---|---|---|
| Summarize Notifications / Summarize Notifications From | Notifications | L-iOS |
| Summarize content in direct messages and groups of notifications making them more succinct and easier to read.\n\nSummaries may contain errors. | Notifications footer | L-iOS |
| These are beta features. May contain errors. | Notifications › Apple Intelligence footer | L-iOS |
| Include both overdue and due today items in badge count. | Reminders | L-iOS |
| Show all-day reminders as overdue starting on the next day. | Reminders | L-iOS |
| When this is on, every new Breathe session will default to the duration of your previously completed session. | Breathe | L-iOS |
| When this is on, you can interact with the interface using eye and hand gestures. | Guided Access | L-iOS |
| Help developers and other users know what you think by letting apps ask for product feedback. | App Store › In-App Ratings & Reviews | L-iOS |
| Allow iPhone to suggest %@ when you make a request that requires it. | ChatGPT extension | L-iOS |
| Allow %@ to use wireless data? | Cellular | L-iOS |
| A secure code lets you find each other in AirDrop when nearby for 30 days. You can change this at any time in Settings. | AirDrop | L-iOS |
| You decide what gets shared with %1$@ and you can turn %2$@ off at any time in Settings. | ChatGPT extension | L-iOS |
| Your requests are anonymous and won’t be used to improve %@ models. | ChatGPT extension | L-iOS |
| If you sign in, %1$@ can keep a record of your requests. | ChatGPT extension | L-iOS |
| When you connect a %1$@ account, your requests are subject to %2$@’s privacy policy. … | ChatGPT extension | L-iOS |
| About Apple Intelligence & Privacy… | Image Playground | L-iOS |
| About Siri & Privacy… / About Translation & Privacy… / About Photos & Privacy… | various | L-iOS |
| About Extensions & Privacy… | ChatGPT extension | L-iOS |
| See how your data is managed… | Podcasts, Game Center | L-iOS |
| Your progress is recorded on activities your teacher assigns in Schoolwork. To find out more, ask your teacher or go to Settings. | ClassKit | L-iOS |
| Your progress on assigned activities in %@ will be shared with teachers in the following class: %@. | ClassKit transparency banner | L-iOS |

Pattern:
- The row label is a noun phrase or an imperative in title case ("Summarize Notifications", "Include Past Due Reminders").
- The footer begins with the effect, as a verb without a subject or as "When this is on, …". It describes behaviour, not the switch. It is one or two sentences with a period.
- Limits go in their own short paragraph: "Summaries may contain errors."
- Data use is said in second person and concretely: what is shared, with whom, and how to undo it ("You decide what gets shared with … and you can turn … off at any time in Settings.").
- Privacy links follow fixed shapes: "About {Feature} & Privacy…" (with "&" and "…") and "See how your data is managed…".
- Places are named as places: "in Settings", "go to Settings".

## 7. Onboarding, Welcome and What’s New

| Title | Blurb | App | Source |
|---|---|---|---|
| What’s New in Wallet (screen) | Create passes, split the bill, and learn about how Siri is enhancing Wallet. | Wallet | L-iOS |
| Split the Bill with Apple Cash | Use a picture of a receipt to calculate what you owe, or let friends pay you back. | Wallet | L-iOS |
| Insights Across Accounts | Get a complete view of your connected accounts, including spending insights, recurring transactions, and subscriptions. | Wallet | L-iOS |
| Create Passes | Add your QR or barcode-based passes to Wallet. | Wallet | L-iOS |
| Apple Intelligence and Siri | Siri will automatically find orders in Mail. (+ link "Manage in Settings") | Wallet | L-iOS |
| What’s New in Game Center (screen) | See all your friends’ play activity and achievements on the redesigned dashboard and player profiles. | Game Center | L-iOS |
| Activity Widget | Stay on top of your achievements and see the latest activity from friends right on your Home Screen. | Game Center | L-iOS |
| Activity Access | Tap the Game Center welcome banner to quickly access your latest game activity. (Mac: "Click …") | Game Center | L-iOS |
| What’s New in Voice Control (screen) | — | Voice Control | L-iOS |
| Flexible Item Names | Powered by Apple Intelligence, you can now use more flexible item names in your commands. | Voice Control | L-iOS |
| Expanded Bluetooth Support | Use Voice Control with Bluetooth headsets, including AirPods. | Voice Control | L-iOS |
| New Scroll Commands | Enhanced scrolling intelligence for improved navigation, allowing more flexibility and control. | Voice Control | L-iOS |
| What’s New in Messages (screen) | — | Messages | L-iOS |
| Improved Search | Search can help you find exactly what you’re looking for, including links, photos, and contacts. | Messages | L-iOS |
| New Memoji | Have fun with the Memoji sticker packs and add new accessories, makeup, and more to your Memoji. | Messages | L-iOS |
| You’re in Control | (ChatGPT extension onboarding heading) | ChatGPT extension | L-iOS |
| Image Creation / Integrates with Siri | Create text or images from just a description. / More in depth Siri answers and insights about photos and documents. | ChatGPT extension | L-iOS |
| What’s New in AirPods | (button: Continue) | AirPods | L-iOS |
| Welcome to Feedback Assistant / Welcome to Music Recognition / Welcome to iCloud Drive | — | various | L-iOS |
| Welcome To Settings | (capital "To": a slip) | Settings | L-iOS |

Pattern:
- The screen title is "What’s New in {App}" or "Welcome to {App}". The button is "Continue".
- Each item has a bold title of two to four words in title case: a noun phrase ("Improved Search", "Activity Widget") or an imperative ("Create Passes", "Split the Bill with Apple Cash").
- The blurb is one sentence, rarely two, and begins with a verb ("Use…", "Get…", "Add…", "Stay on top of…", "See…"). It says what you can do and stops. Words like "new" and "now" are kept to a minimum ("you can now use").
- A subtitle on the summary screen joins the items into one sentence: "Create passes, split the bill, and learn about…".

## 8. Apple Intelligence and other AI wording

| String | Where | Source |
|---|---|---|
| Summarized by Apple Intelligence | notification summary attribution | L-iOS |
| Apple Intelligence • Check important info for mistakes. | Magnifier, LLM warning | L-iOS |
| Summaries may contain errors. | Notifications settings | L-iOS |
| This is a beta feature. Summaries may contain errors. | Notification summary onboarding | L-iOS |
| These are beta features. May contain errors. | Notifications footer | L-iOS |
| Continue summarizing groups of notifications from %@? Summaries may contain errors. | in-stack suggestion | L-iOS |
| Do Not Summarize Notifications | button | L-iOS |
| Summarize / Summarize Text / Proofread / Proofread Text | Writing Tools | L-iOS |
| Writing Tools aren’t designed to work with this type of content. | Writing Tools note | L-iOS |
| Turn on Apple Intelligence to use Writing Tools. | Writing Tools | L-iOS |
| Report a Concern / Report a Concern… | Writing Tools, Image Playground, Podcasts | L-iOS |
| If something isn’t right, you can report a concern. | Image Playground | L-iOS |
| Thumbs Up | Writing Tools feedback | L-iOS |
| Use %@ / Use Extension / Confirm Requests / Anonymous Requests | ChatGPT extension | L-iOS |
| If %1$@ can help, iPhone will confirm the request before sending anything to %2$@. Sending a file will always require a confirmation. | ChatGPT extension | L-iOS |
| iPhone works with %@ in a way that preserves your privacy. | ChatGPT extension | L-iOS |
| You’ll have access to basic and advanced %@ capabilities until you reach your daily limit. If you exceed the limits, access will be restricted for up to 24 hours. | ChatGPT extension | L-iOS |
| Over Limit | ChatGPT extension | L-iOS |
| Apple Intelligence & Siri | settings section | L-iOS |
| Prioritize Notifications | Notifications | L-iOS |

Pattern:
- Attribution is a past participle plus the agent: "Summarized by Apple Intelligence". The AI is named as a product, never as "AI".
- Uncertainty is short and fixed: "Summaries may contain errors." or "Check important info for mistakes." Beta status is said plainly: "This is a beta feature."
- Feature verbs are bare imperatives: "Summarize", "Proofread". The result is a noun: "Summary".
- Before anything leaves the device, the text describes the confirmation step ("will confirm the request before sending anything"). Privacy is put first ("in a way that preserves your privacy", "Your requests are anonymous…").
- Feedback is "Report a Concern" (title case, sometimes with "…") and "Thumbs Up". Apple does not write "Bad response".

## 9. Sign-in and account wording

| String | Where | Source |
|---|---|---|
| Sign In / Sign In… (Mac) / Signing In… | ChatGPT extension | L-iOS |
| Sign Out / Sign Out… (Mac) / Signing Out… | ChatGPT extension | L-iOS |
| Sign In to Use %@ / Sign In and Enable %@ | ChatGPT extension | L-iOS |
| Sign In Canceled | ChatGPT extension | L-iOS |
| Sign in is restricted on this device. / Sign in is unavailable on this device. | ChatGPT extension | L-iOS |
| Signed in as %@ | Game Center | L-iOS |
| Signed in as %@.\n\nYou can sign in with a different Apple Account that is enrolled in … | Software Update | L-iOS |
| Sign in with Apple | Settings | L-iOS |
| Sign in with an email or phone number to use iCloud, the App Store, and other Apple services. | Setup | L-iOS |
| Email or Phone Number | Setup field | L-iOS |
| Forgot Password? | Setup, AuthKit alert title | L-iOS |
| Forgot password? | Apple Account settings, AuthKit button | L-iOS |
| Sign in with Passkey | iCloud.com sign-in (quoted in guide) | iC-doc |
| Sign Out Of All Browsers | iCloud.com settings (quoted in guide) | iC-doc |
| Session expired | ChatGPT extension | L-iOS |
| Device Management: Sign In Required | ChatGPT extension | L-iOS |

Pattern:
- The verb is "Sign In" / "Sign Out" (two words, title case on buttons). In running text it is "sign in" and "sign in to …"; the noun stays "Sign in" ("Sign in is restricted…"). "Log in" and "Login" appear only in older Feedback strings ("Login Session Expired").
- The state line is "Signed in as {name}".
- Field labels name the accepted values: "Email or Phone Number". "Forgot Password?" (title case) and "Forgot password?" (sentence case) both ship.

## 10. Notifications Apple's own apps send

| Title | Body | App | Source |
|---|---|---|---|
| New Work Available | Your teacher sent “%@” in %@. | Schoolwork (ClassKit) | L-iOS |
| Work Due Tomorrow | Just a reminder that “%@” is due tomorrow. | Schoolwork | L-iOS |
| Work Due Tomorrow | Just a reminder that you have %d tasks due tomorrow. | Schoolwork | L-iOS |
| Work Past Due | “%@” is past due. (en_US variant: “%@” is overdue.) | Schoolwork | L-iOS |
| Work Past Due | You have %d tasks past due this week. | Schoolwork | L-iOS |
| %@ Updated | Your teacher updated “%@”. | Schoolwork | L-iOS |
| Assignment Update | Your teacher is asking you to update “%@” on “%@”. | Schoolwork | L-iOS |
| — | Your teacher returned “%@”. | Schoolwork | L-iOS |
| — | Your teacher changed the “%@” due date to %@. | Schoolwork | L-iOS |
| — | Your teacher removed the due date from “%@”. | Schoolwork | L-iOS |
| Ready to Be Reviewed | “%@” is ready for review. | Schoolwork (teacher) | L-iOS |
| Activity Done! | Great Job! You finished “%@” from %@. | Schoolwork progress banner | L-iOS |
| Almost There! | Keep going for another %@ to complete your activity. | Schoolwork | L-iOS |
| Activity Complete. | Great job. You’ve completed your timed app activity. | Schoolwork | L-iOS |
| Weekly Report Available | — | Screen Time | L-iOS |
| — | Your task can’t be completed because your iPhone is not connected to the internet. | Siri | L-iOS |
| — | Screen Recording video saved to Photos | Control Center | L-iOS |
| Notification action: Mark as Completed | — | Reminders | L-iOS |

Pattern:
- The title is a two- to four-word status in title case with no period ("Work Due Tomorrow", "New Work Available").
- The body is one sentence with the item's name in curly quotes, and the actor named ("Your teacher sent…").
- Lateness is a flat statement ("“%@” is past due."). There is no "Don't forget!" or "Hurry". The soft opener "Just a reminder that…" is used only for things not yet due.
- Batches are counted: "You have %d tasks past due this week."
- Exclamation marks appear only in progress encouragement ("Activity Done!", "Almost There!").

## 11. Ratings, feedback and help

| String | Where | Source |
|---|---|---|
| Enjoying %@? | in-app review prompt title | L-iOS |
| Tap a star to rate it on the App Store. | in-app review message | L-iOS |
| Submit / Not Now / Cancel / OK | in-app review buttons | L-iOS |
| Thanks for your feedback. | after rating | L-iOS |
| You can also write a review. | after rating | L-iOS |
| Write a Review | App Store | L-iOS |
| Tap to Rate / Tap to Rate: / Click to Rate (Mac) | App Store, Cooking | L-iOS |
| In-App Ratings & Reviews | App Store setting | L-iOS |
| Send Feedback / Could Not Send Feedback | TestFlight, Pages | L-iOS |
| Report a Problem / Report A Problem | Maps, Game Center (both forms ship) | L-iOS |
| Report a Concern | Apple Intelligence features | L-iOS |
| Helpful? + Yes / No → Thanks for your feedback. | support.apple.com article footer | KB |
| Please don’t include any personal information in your comment. | support.apple.com feedback box | KB |
| Get suggestions | support.apple.com "Need more help?" | KB |

Pattern:
- The ask is a short question about the person's experience ("Enjoying {App}?"), followed by one instruction sentence.
- Thanks is one plain sentence: "Thanks for your feedback."
- Apple writes "rate", "review" and "feedback". It does not write "love", "help us" or "it only takes a minute".

## 12. School wording (Schoolwork and Classroom)

| String | Where | Source |
|---|---|---|
| Due Next / Done | student sidebar lists | SW-doc |
| Due / Done | per-class filter | SW-doc |
| Mark Done | student button | SW-doc |
| submit your work, turn in assessments, see your progress | guide intro verbs | SW-doc |
| hand-in activity | activity type | SW-doc |
| Not Started, In Progress, Ready to Review, Continue Reviewing, Reviewed, Returned, Past Due | teacher statuses for student work | SW-doc |
| Ready For Review / Mark as Viewed / Mark All as Viewed | teacher assignment review | SW-doc |
| Drafts, Imported, Scheduled, Sent, Completed, Favorites | teacher filters | SW-doc |
| Completion, Letter System, Number System, Point System, Satisfactory Scale, Custom | review (grading) types | SW-doc |
| Overall Progress | student progress view | SW-doc |
| N/A (Not Applicable) | no progress data | SW-doc |
| Student Progress | ClassKit alert title | L-iOS |
| Your teacher returned “%@”. / Your teacher is asking you to update “%@” on “%@”. | notifications | L-iOS |
| “%@” is past due. / “%@” is overdue. | notifications | L-iOS |
| %@ just submitted a revision to “%@”. | teacher notification | L-iOS |
| You have %d assignments ready for review. | teacher notification | L-iOS |
| Untitled Class | default class name | L-iOS |
| Schoolwork sends a notification every day at 4:00 p.m. with a summary of work due the next day, and every Monday with a summary of all past due work | notification schedule (paraphrase) | SW-doc |

Pattern:
- The nouns are class, assignment, assessment, activity, handout (internal key), work and progress. Students "submit" work, "turn in" assessments, and tap "Mark Done". Teachers "send", "return", "review" and "mark as viewed". Apple says "past due" or "overdue", never "late" or "missing".
- The grading word is "review" (Ready to Review, Reviewed), and the scale is a "review type". "Score" and "grade" appear only inside the type names ("Point System", "Letter System").
- The student's lists are action-led: "Due Next" and "Done".
- Messages to the student name the teacher as the one who acted ("Your teacher…"). The student is never scolded.

## 13. Accessibility text Apple ships

| String | Kind | Source |
|---|---|---|
| Double-tap to mark as completed | hint, Reminders (older "Double tap…" variant also ships) | L-iOS |
| To mark as completed, press Control-Option-Space. | Mac VoiceOver hint, Reminders | L-iOS |
| Activate to mark as incomplete | hint, Calendar/Reminders | L-iOS |
| Press this button to show completed reminders | hint | L-iOS |
| Double tap to edit | hint, Calendar | L-iOS |
| Double-tap to show less | hint, Search | L-iOS |
| More / Close / Dismiss | button labels (many apps) | L-iOS |
| No events today | label | L-iOS |
| in %@ / Now / In Progress | event time labels | L-iOS |
| Event needs reply / Has attachments / Repeats | event traits | L-iOS |
| %d tasks due today | badge, spoken | L-iOS |
| %@, %u unread items (example in comment: "Announcements, 19 unread items") | count label | L-iOS |
| %d unread | back button | L-iOS |
| Message copied / shared link copied to clipboard | announcement | L-iOS |
| Not syncing to iCloud %lld Songs | status label | L-iOS |

Pattern:
- Labels are a bare noun or verb ("More", "Close"). The hint begins with the gesture and ends with the result, lowercase after the first word, no period: "Double-tap to mark as completed". Newer strings write "Double-tap" with a hyphen.
- Counts are spoken as "{name}, {n} unread items": name first, then a comma, then the count with its noun.
- Announcements are past participles in sentence case: "Message copied".

## 14. Tooltips (macOS help tags) and menu items

| String | App | Source |
|---|---|---|
| Archive selected messages | Mail | L-mac |
| Delete selected messages | Mail | L-mac |
| Reply to sender of selected message | Mail | L-mac |
| Reply to all recipients of the selected message | Mail | L-mac |
| Create a new tab | Mail | L-mac |
| Get new messages in all accounts | Mail | L-mac |
| Attach a file to this message | Mail | L-mac |
| Add senders of selected messages to Contacts | Mail | L-mac |
| Show addresses / Show Mail Activity / Hide Mail Activity | Mail | L-mac |
| Click to encrypt this message / Click to turn off encryption for this message | Mail | L-mac |
| Choose which address to send this message from | Mail | L-mac |
| Open a detailed description of Mail Privacy Protection | Mail | L-mac |
| Click to close this tab; Option-click to close all tabs except this one | Mail | L-mac |
| Show or hide the workflow log | Automator | L-mac |
| Add a delegate | Calendar | L-mac |
| Shows the Get Info window for an item or items | Finder | L-mac |
| Export as PDF… / Settings… / Go to Today / Show Sidebar / New Reminder | menus | L-mac |

Pattern:
- A help tag is an imperative verb phrase in sentence case with no period ("Delete selected messages"). The object is often "selected …", sometimes without "the".
- Tags for toggles say what clicking does ("Click to encrypt this message"). Modifier keys follow a semicolon.
- Menu items are in title case. A trailing "…" means a window or dialog follows ("Export as PDF…", "Settings…").

## 15. Copy, save, share and export confirmations

| String | Where | Source |
|---|---|---|
| Link Copied | Photos shared albums, toast | L-iOS |
| iCloud Link Copied | Photos | L-iOS |
| Message copied | Messages (VoiceOver) | L-iOS |
| Saved to Photos | Shazam, screen recording, Image Explorer | L-iOS |
| Recording Saved to Photos | ReplayKit | L-iOS |
| Screen Recording video saved to Photos | notification | L-iOS |
| Export Browsing Data | Safari | L-iOS |
| Choose where you would like to export your browsing data. You can send it directly to a compatible web browser or save it as a file. | Safari | L-iOS |
| There aren't any compatible web browsers to receive the exported browser data, but you can export to a file instead. (straight apostrophe) | Safari | L-iOS |
| You can download your data from your temporary iCloud storage, or transfer directly from your iPhone. | Setup | L-iOS |

Pattern:
- A toast is a past participle with its object and, if useful, its destination, in title case: "Link Copied", "Saved to Photos". There is no "Successfully" and no exclamation mark.
- Export flows open with "Choose where…" and offer a fallback in the same sentence ("…but you can export to a file instead.").

## 16. Counts and plurals

| String (one / other / zero) | Where | Source |
|---|---|---|
| %lu Note / %lu Notes / No Notes | Notes, title style | L-iOS |
| %lld note / %lld notes / No notes | Notes, sentence style | L-iOS |
| Found %lu notes | Notes search | L-iOS |
| %d reminder / %d reminders / No Reminders | Siri Suggestions banner | L-iOS |
| %d event / %d events / No events | Calendar (VoiceOver) | L-iOS |
| 1 item / %d items / No items | Wallet receipts | L-iOS |
| %d item found / %d items found / No items found | Spotlight | L-iOS |
| Delete Reminder / Delete %d Reminders | Reminders button | L-iOS |
| %@ Reminder Overdue / %@ Reminders Overdue | Reminders | L-iOS |
| %d Overdue | Reminders widget | L-iOS |
| [number] Completed | Reminders on iCloud.com (quoted) | iC-doc |
| Downloading %1$@ of %2$@ | Mail | L-iOS |
| %d unread | Messages | L-iOS |
| %lld Workout Summary / %lld Workout Summaries | Moments | L-iOS |

Pattern:
- Every count is a real plural rule with one, other and often zero. Zero becomes "No {Nouns}"; Apple never writes "0 notes".
- Capitalization follows placement: title style for headers and buttons ("3 Notes", "Delete 3 Reminders"), sentence style for inline and spoken text ("3 notes").
- Progress is "{verb}ing {x} of {y}". A status count puts the number first and the state after it ("2 Overdue", "12 Completed").

---

## (a) Reusable sentence shapes (with real Apple examples)

1. `No {Nouns}` — "No Reminders"
2. `No {Nouns} {Qualifier}` — "No Items Due Today"
3. `All {Nouns} Completed` — "All Reminders Completed"
4. `There were no results for “{query}”.` — Phone
5. `Delete {Thing}?` — "Delete Reminder?"
6. `Delete {kind} “{name}”?` — "Delete list “%@”?"
7. `This {thing} will be permanently deleted. This action can’t be undone.` — Journal
8. `{n} completed {nouns} will be deleted from this list. This can’t be undone.` — Reminders
9. `These {nouns} will be deleted from all your devices.` — Phone
10. `This will also delete {what}, including {edge case}.` — Reminders
11. `Are you sure you want to discard your changes?` — Reminders
12. `Can’t {Verb} {Thing}` (title) — "Can’t Open Template"
13. `Couldn’t {Verb}` (title) — "Couldn’t Connect"
14. `{App} couldn’t {verb} {thing}. Please try again later.` — "Reminders couldn’t remove the shared copy from iCloud. Please try again later."
15. `The {thing} can’t be {verbed} right now. Check your internet connection and try again.` — Reminders
16. `{App} can’t {verb} because your {device} is not connected to the internet.` — Safari
17. `There may be a problem with the server or network.` — iCloud Drive
18. `{Feature} isn’t available in this region.` — ChatGPT extension
19. `Turn on {Feature} to use {Feature}.` — "Turn on Apple Intelligence to use Writing Tools."
20. `To use {capability}, {do this}.` — "To use all Writing Tools capabilities, connect to the internet."
21. `Couldn’t Load Content` + `Tap to retry.` — News
22. `You’re Offline` — Podcasts
23. `{Verb}ing {Object}…` — "Checking for Mail…"
24. `Updated Just Now` / `Updated {relative time}` — Mail, Podcasts
25. `{Verb}ing {x} of {y}` — "Downloading %1$@ of %2$@"
26. `Today at {time}` / `Yesterday at {time}` — Settings
27. `{n} Overdue` — Reminders widget
28. `{n} {nouns} due today` — Home Screen badge
29. `What’s New in {App}` — "What’s New in Wallet"
30. `{Feature Name}` + `{Verb} {what you can do}.` — "Create Passes" / "Add your QR or barcode-based passes to Wallet."
31. `When this is on, {effect}.` — Breathe
32. `Allow {device} to {verb} {thing} when {condition}.` — ChatGPT extension
33. `You decide what gets shared with {X} and you can turn {X} off at any time in Settings.` — ChatGPT extension
34. `About {Feature} & Privacy…` — "About Apple Intelligence & Privacy…"
35. `See how your data is managed…` — Podcasts
36. `{Verbed} by {Agent}` — "Summarized by Apple Intelligence"
37. `{Outputs} may contain errors.` — "Summaries may contain errors."
38. `This is a beta feature.` — notification summaries
39. `If something isn’t right, you can report a concern.` — Image Playground
40. `Signed in as {name}` — Game Center
41. `Sign In to Use {Feature}` — ChatGPT extension
42. `There was a problem signing in to your account.` — ChatGPT extension
43. `Enjoying {App}?` + `Tap a star to rate it on the App Store.` — in-app review
44. `Thanks for your feedback.` — in-app review, support site
45. `Your teacher {verbed} “{item}”.` — "Your teacher returned “%@”."
46. `Just a reminder that “{item}” is due tomorrow.` — Schoolwork
47. `“{item}” is past due.` — Schoolwork
48. `You have {n} {nouns} past due this week.` — Schoolwork
49. `{Thing} Copied` / `Saved to {Place}` — "Link Copied", "Saved to Photos"
50. `{Verb} selected {nouns}` (tooltip) — "Delete selected messages"
51. `Double-tap to {result}` (VoiceOver hint) — "Double-tap to mark as completed"
52. `{name}, {n} unread items` (spoken count) — Feedback Assistant
53. `Keep going for another {time} to complete your activity.` — Schoolwork
54. `You can still use {X} with {Y}.` — ChatGPT extension, after turning something off

## (b) Words and constructions Apple's interface text does not use

None of these appeared in today's searches of Apple's own strings; several were searched for and returned nothing.
- "Oops", "Uh-oh", "Whoops", "Something went wrong" as a title. Apple says "An error occurred while using Writing Tools." or names the failure ("Couldn’t Connect").
- "Successfully" or "has been successfully …". Apple writes "Saved to Photos", "Link Copied".
- "Are you really sure", "Warning:" at the start of a sentence, and all-caps warnings (all caps appears only on watch-face complications such as "NO EVENTS TODAY").
- "Yes" / "No" as alert buttons. The buttons repeat the verb. ("Yes/No" appears only on the support site's "Helpful?" widget.)
- "Click here", "here" as link text in apps. (apple.com's legal footer has one "here".)
- "Login" or "log in" as the action. Apple uses "Sign In". "Login" survives only in "Login Session Expired".
- "Late", "missing" or "you forgot" for school work. Apple uses "past due" and "overdue".
- "AI", "the AI", "our AI", "smart" or "magic" for model features. Apple names the product ("Apple Intelligence") or the action ("Summarize").
- "Hallucinate" and "may be inaccurate". Apple writes "may contain errors", "Check important info for mistakes."
- "No thanks", "Maybe later", "Skip for now". Apple uses "Not Now" and "Set Up Later".
- Emoji in system text, and exclamation marks outside encouragement.
- "Please" anywhere except "Please try again later."
- "Your session has timed out." Apple writes "Session expired".
- "0 items". Apple writes "No Items".
- Straight quotes and three dots. Apple uses ’ “ ” and the single "…" character (with rare slips, below).

## (c) How Apple's web properties differ from its native apps

- **apple.com (marketing):** action links are in sentence case: "Learn more", "Buy", "Shop iPhone", "Shop gifts", "Compare all models", "Shop with a Specialist online". Product names keep their own capitals. Footer headings use title case ("Shop and Learn", "Manage Your Apple Account"). Link text carries hidden context for screen readers ("Learn more, Apple Trade In").
- **support.apple.com (documentation and help):** article titles are in sentence case ("If you can’t send or receive email on Mac"). Interface items are quoted in their native title case without quotation marks ("choose Show Completed"); whole alerts are quoted in curly or straight quotes. The feedback widget is "Helpful?" with Yes and No, then "Thanks for your feedback."; the escalation link is "Get suggestions". Straight and curly apostrophes are mixed in the same article (the article 102562 title "If iCloud Mail isn't working" sits next to "can’t").
- **iCloud.com (web app):** follows native title case on buttons and commands ("Recover All", "Restore Files", "Restore Calendars and Reminders", "Show Completed", "Data Recovery", "Find Devices", "Sign Out"), and the guide says "select" rather than "tap"/"click". It even over-capitalizes: "Sign Out Of All Browsers" capitalizes "Of". Sign-in mixes forms ("Sign in with Passkey").
- **Tone:** the web marketing voice is the only place with persuasive verbs ("Shop", "Buy"). Native apps and iCloud.com stay neutral and functional. Help pages are second person, imperative and procedural ("Make sure that…", "Try again later").

## Places where Apple's shipped strings break its own rules

- A literal escape sequence ships in Reminders: "Learn moreu{2026}" (meant to be "Learn more…"). Next to it, Reminders also ships "Learn More", "Learn More…" and "Learn more…".
- "Welcome To Settings" capitalizes "To", which title-case rules leave lowercase. Every other welcome screen writes "Welcome to".
- "%@ – Payment not Completed" capitalizes the participle after a lowercase "not" (Business chat), next to "Payment Not Completed".
- "Mark All Overdue to Today" and "Mark all Overdue to Today" both ship in Reminders.
- "Report a Problem" (Maps) and "Report A Problem" (Game Center); "Forgot Password?" and "Forgot password?" (Setup vs. Apple Account settings).
- Straight apostrophes ship in "There aren't any compatible web browsers…" (Safari export), against Apple's curly-quote rule.
- The irreversibility sentence has four forms ("This action can’t be undone." / "This action cannot be undone." / "This can’t be undone." / "This cannot be undone."). Journal ships the same message both ways under one key.
- Errors use can’t, cannot, couldn’t and "Unable to" side by side, sometimes in one app: the ChatGPT extension has "Unable to Sign In" next to "%@ isn’t available in this region."
- "Activity Complete." is a Schoolwork notification title that ends in a period; titles elsewhere do not.
- "Great Job!" capitalizes "Job" in a sentence ("Great Job! You finished…"), while its sibling says "Great job."
- iCloud.com's "Sign Out Of All Browsers" (capital "Of"), as above.
- Hyphenation drifts: "Double tap to …" and "Double-tap to …" both ship under one key.
