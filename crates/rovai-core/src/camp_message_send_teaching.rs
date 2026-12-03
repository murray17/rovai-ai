pub const CAMP_MESSAGE_SEND_STEER_HELP: &str = "Add --steer to --to when the message is for the recipient's current work, such as a correction or a result they asked for. Omit --steer for separate work. If it can't join their current work, it queues normally.";

pub const CAMP_MESSAGE_SEND_SUMMARY: &str = "Publish one public Thread message. --to wakes each Agent that must continue work on it, including one waiting for your result; never address Agents for acknowledgement, agreement, thanks, closure, standby, no-new-information, or repeated conclusions. --public-only wakes no Agent. Ordinary public messages are already visible to the User; use --to-user only for a new unresolved User decision, answer, or action, or an explicitly requested important-result notification. Check recipients in the result. Success proves only that the message and its routing were committed, not that recipient work started or finished.";

pub const CAMP_MESSAGE_SEND_FILE_HELP: &str = "Prefer Markdown file links; use --file for requested attachments or channel file delivery. --file accepts files or directories; repeat for multiple attachments.";

pub const CAMP_MESSAGE_SEND_INPUT_HELP: &str =
    "Input: direct flags, or --input-file <path> with send flags except --body.";

pub const CAMP_MESSAGE_SEND_BODY_HELP: &str = "Use --body for single-line text, including Markdown; \\n is sent as two characters, not a line break.\n\
     For multiline text, including paragraphs, lists or code blocks, use a file-write tool to write the reply text itself, with real newlines, to a UTF-8 file.\n\
     After a successful send, delete files you created solely as temporary input for that send.";

pub const CAMP_MESSAGE_SEND_TO_HELP: &str =
    "Agent recipient to wake; repeat for parallel work. Invalid with --public-only.";

pub const CAMP_MESSAGE_SEND_PUBLIC_ONLY_HELP: &str = "Wake no Agent: recipients is empty and no Agent Delivery is created. Invalid with --to; may combine with --to-user.";

pub const CAMP_MESSAGE_SEND_TO_PRINCIPAL_HELP: &str = "Mention the User and create an Inbox notification. Creates no Agent Delivery, does not imply approval, and is never inherited; may combine with --public-only.";

pub const CAMP_MESSAGE_SEND_HELP_EXAMPLES: [&str; 4] = [
    "rovai send --public-only --body 'Updated [src/example.rs](src/example.rs).'",
    "Write a temporary body file (e.g. reply.md):\n  Result:\n\n  Updated [src/example.rs](src/example.rs).\nAfter the write succeeds:\n  rovai send --public-only --input-file reply.md",
    "rovai send --to agent_5 --body 'Please reproduce on the previous client build and return the version and result.'",
    "rovai send --public-only --to-user --body 'Please choose whether to roll back the client or continue the token investigation.'",
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn principal_attention_teaching_is_message_local_and_not_agent_routing() {
        assert!(CAMP_MESSAGE_SEND_SUMMARY.contains("already visible to the User"));
        assert!(
            CAMP_MESSAGE_SEND_SUMMARY.contains("a new unresolved User decision, answer, or action")
        );
        assert!(
            CAMP_MESSAGE_SEND_SUMMARY
                .contains("an explicitly requested important-result notification")
        );
        assert_eq!(
            CAMP_MESSAGE_SEND_TO_PRINCIPAL_HELP,
            "Mention the User and create an Inbox notification. Creates no Agent Delivery, does not imply approval, and is never inherited; may combine with --public-only."
        );
    }

    #[test]
    fn agent_routing_teaching_exposes_intent_and_postcondition() {
        assert!(CAMP_MESSAGE_SEND_SUMMARY.contains("including one waiting for your result"));
        assert!(CAMP_MESSAGE_SEND_SUMMARY.contains("Check recipients"));
        assert_eq!(
            CAMP_MESSAGE_SEND_TO_HELP,
            "Agent recipient to wake; repeat for parallel work. Invalid with --public-only."
        );
        assert!(CAMP_MESSAGE_SEND_PUBLIC_ONLY_HELP.contains("recipients is empty"));
        assert_eq!(
            CAMP_MESSAGE_SEND_STEER_HELP,
            concat!(
                "Add --steer to --to when the message is for the recipient's current work, ",
                "such as a correction or a result they asked for. Omit --steer for separate work. ",
                "If it can't join their current work, it queues normally."
            )
        );
        assert_eq!(
            CAMP_MESSAGE_SEND_FILE_HELP,
            "Prefer Markdown file links; use --file for requested attachments or channel file delivery. --file accepts files or directories; repeat for multiple attachments."
        );
    }

    #[test]
    fn examples_keep_public_agent_and_principal_attention_separate() {
        assert_eq!(CAMP_MESSAGE_SEND_HELP_EXAMPLES.len(), 4);
        assert_eq!(
            CAMP_MESSAGE_SEND_HELP_EXAMPLES[0],
            "rovai send --public-only --body 'Updated [src/example.rs](src/example.rs).'"
        );
        assert!(CAMP_MESSAGE_SEND_HELP_EXAMPLES[0].contains("--public-only"));
        assert!(CAMP_MESSAGE_SEND_HELP_EXAMPLES[1].contains("e.g. reply.md"));
        assert!(CAMP_MESSAGE_SEND_HELP_EXAMPLES[1].contains("--input-file reply.md"));
        assert!(CAMP_MESSAGE_SEND_HELP_EXAMPLES[1].contains("--public-only"));
        assert!(!CAMP_MESSAGE_SEND_HELP_EXAMPLES[1].contains("--to-user"));
        assert!(CAMP_MESSAGE_SEND_HELP_EXAMPLES[2].contains("--to agent_5"));
        assert!(!CAMP_MESSAGE_SEND_HELP_EXAMPLES[2].contains("--to-user"));
        assert!(CAMP_MESSAGE_SEND_HELP_EXAMPLES[3].contains("--public-only"));
        assert!(CAMP_MESSAGE_SEND_HELP_EXAMPLES[3].contains("--to-user"));
        assert!(!CAMP_MESSAGE_SEND_HELP_EXAMPLES[3].contains("--to agent_5"));
        assert!(
            CAMP_MESSAGE_SEND_HELP_EXAMPLES
                .iter()
                .all(|example| !example.contains("--file"))
        );
    }
}
