pub const CAMP_MESSAGE_SEND_STEER_HELP: &str = "Add --steer to --to when the message is for the recipient's current work, such as a correction or a result they asked for. Omit --steer for separate work. If it can't join their current work, it queues normally.";

pub const CAMP_MESSAGE_SEND_SUMMARY: &str = "Publish one public Thread message. --to wakes each Agent that must continue work on it, including one waiting for your result; never address Agents for acknowledgement, agreement, thanks, closure, standby, no-new-information, or repeated conclusions. --public-only wakes no Agent. Ordinary public messages are already visible to the User; use --to-user only for a new unresolved User decision, answer, or action, or an explicitly requested important-result notification. Check recipients in the result. Success proves only that the message and its routing were committed, not that recipient work started or finished.";

pub const CAMP_MESSAGE_SEND_FILE_HELP: &str = "Prefer Markdown file links; use --file for requested attachments or channel file delivery. --file accepts files or directories; repeat for multiple attachments. Files are not copied; do not delete them after sending.";

pub const CAMP_MESSAGE_SEND_INPUT_HELP: &str =
    "Input: direct flags, or --input-file <path> with send flags except --body.";

pub const CAMP_MESSAGE_SEND_BODY_HELP: &str = "Use --body for single-line text, including Markdown; \\n is sent as two characters, not a line break.\n\
     For multiline text, including paragraphs, lists or code blocks, use a file-write tool to write the reply text itself, with real newlines, to a UTF-8 file.\n\
     After a successful send, delete the body file you created solely for --input-file.";

pub const CAMP_MESSAGE_SEND_THREAD_HELP: &str = "Post in another Thread. Ask members there (even yourself) for context beyond public history. To answer a message with fromThread, pass its id and --to the sender.";

pub const CAMP_MESSAGE_SEND_TO_HELP: &str = "Agent recipient to wake; repeat for parallel work. A non-member joins the Thread. Invalid with --public-only.";

pub const CAMP_MESSAGE_SEND_PUBLIC_ONLY_HELP: &str = "Wake no Agent: recipients is empty and no Agent Delivery is created. Invalid with --to; may combine with --to-user.";

pub const CAMP_MESSAGE_SEND_TO_PRINCIPAL_HELP: &str = "Mention the User and create an Inbox notification. Creates no Agent Delivery, does not imply approval, and is never inherited; may combine with --public-only.";

pub const CAMP_MESSAGE_SEND_HELP_EXAMPLES: [&str; 4] = [
    "rovai send --public-only --body 'Updated [src/example.rs](src/example.rs).'",
    "Write a temporary body file (e.g. reply.md):\n  Result:\n\n  Updated [src/example.rs](src/example.rs).\nAfter the write succeeds:\n  rovai send --public-only --input-file reply.md",
    "rovai send --to agent_5 --body 'Please reproduce on the previous client build and return the version and result.'",
    "rovai send --public-only --to-user --body 'Please choose whether to roll back the client or continue the token investigation.'",
];
