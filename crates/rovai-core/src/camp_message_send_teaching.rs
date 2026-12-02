pub const CAMP_MESSAGE_SEND_STEER_HELP: &str = "Add --steer to --to only when new information would change how that member does their current work.";

pub const CAMP_MESSAGE_SEND_SUMMARY: &str = "Publish one public Thread message. --to schedules concrete continuing work for each Agent; never address Agents for acknowledgement, agreement, thanks, closure, standby, no-new-information, or repeated conclusions. --public-only wakes no Agent. Ordinary public messages are already visible to the User; use --to-user only for a new unresolved User decision, answer, or action, or an explicitly requested important-result notification. Check recipients in the result. Success proves only that the message and its routing were committed, not that recipient work started or finished.";

pub const CAMP_MESSAGE_SEND_FILE_HELP: &str = "Prefer Markdown file links; use --file for requested attachments or channel file delivery. --file accepts files or directories; repeat for multiple attachments.";

pub const CAMP_MESSAGE_SEND_INPUT_HELP: &str =
    "Input: direct flags, or --input-file <path> with send flags except --body.";

pub const CAMP_MESSAGE_SEND_BODY_HELP: &str = "Use --body for simple single-line text, including Markdown; \\n remains literal.\n\
     For multiline or complex text, use a file-write tool to write the reply text itself, with real newlines, to a UTF-8 file.\n\
     After a successful send, delete files you created solely as temporary input for that send.";

pub const CAMP_MESSAGE_SEND_TO_HELP: &str =
    "Agent recipient; repeat for parallel work. Invalid with --public-only.";

pub const CAMP_MESSAGE_SEND_PUBLIC_ONLY_HELP: &str = "Wake no Agent: recipients is empty and no Agent Delivery is created. Invalid with --to; may combine with --to-user.";

pub const CAMP_MESSAGE_SEND_TO_PRINCIPAL_HELP: &str = "Mention the User and create an Inbox notification. Use only for a new unresolved User decision, answer, or action, or when the User explicitly requested notification of an important result. The mention applies only to this message. It creates no Agent Delivery and does not imply approval. May combine with --public-only.";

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
            CAMP_MESSAGE_SEND_TO_PRINCIPAL_HELP
                .contains("a new unresolved User decision, answer, or action")
        );
        assert!(
            CAMP_MESSAGE_SEND_TO_PRINCIPAL_HELP
                .contains("User explicitly requested notification of an important result")
        );
        assert!(CAMP_MESSAGE_SEND_TO_PRINCIPAL_HELP.contains("creates no Agent Delivery"));
    }

    #[test]
    fn agent_routing_teaching_exposes_intent_and_postcondition() {
        assert!(CAMP_MESSAGE_SEND_SUMMARY.contains("Check recipients"));
        assert!(CAMP_MESSAGE_SEND_TO_HELP.contains("Invalid with --public-only"));
        assert!(CAMP_MESSAGE_SEND_PUBLIC_ONLY_HELP.contains("recipients is empty"));
        assert!(CAMP_MESSAGE_SEND_STEER_HELP.contains("would change"));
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
