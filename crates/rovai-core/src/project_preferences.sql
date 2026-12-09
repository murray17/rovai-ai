CREATE TABLE host_project_preferences (
    singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
    revision INTEGER NOT NULL DEFAULT 0,
    initialized INTEGER NOT NULL DEFAULT 0
);
INSERT INTO host_project_preferences(singleton) VALUES(1);

CREATE TABLE host_project_directory (
    project_path TEXT PRIMARY KEY NOT NULL,
    display_name TEXT,
    sort_index INTEGER NOT NULL,
    removed_at TEXT
);
CREATE TRIGGER host_project_directory_insert AFTER INSERT ON host_project_directory
BEGIN
    UPDATE host_project_preferences SET revision = revision + 1 WHERE singleton = 1;
END;
CREATE TRIGGER host_project_directory_update AFTER UPDATE ON host_project_directory
BEGIN
    UPDATE host_project_preferences SET revision = revision + 1 WHERE singleton = 1;
END;

CREATE TRIGGER host_project_on_thread_activation
AFTER UPDATE OF activation_state, last_message_sequence ON camp
WHEN NEW.project_binding_kind = 'directory'
    AND NEW.activation_state = 'active'
    AND (OLD.activation_state = 'pending'
         OR (OLD.last_message_sequence = 0 AND NEW.last_message_sequence > 0))
    AND NOT EXISTS(SELECT 1 FROM host_project_directory WHERE project_path = NEW.project_path)
BEGIN
    INSERT INTO host_project_directory(project_path, sort_index)
    VALUES(NEW.project_path, (SELECT COALESCE(MAX(sort_index), 0) + 1 FROM host_project_directory))
    ON CONFLICT(project_path) DO NOTHING;
END;

CREATE TRIGGER host_project_on_private_message
AFTER INSERT ON conversation_message
WHEN NEW.source_camp_message_id IS NULL
BEGIN
    INSERT INTO host_project_directory(project_path, sort_index)
    SELECT camp.project_path, (SELECT COALESCE(MAX(sort_index), 0) + 1 FROM host_project_directory)
    FROM conversation JOIN camp ON camp.id = conversation.camp_id
    WHERE conversation.id = NEW.conversation_id AND camp.project_binding_kind = 'directory'
        AND camp.activation_state = 'active'
        AND NOT EXISTS(SELECT 1 FROM host_project_directory WHERE project_path = camp.project_path)
    ON CONFLICT(project_path) DO NOTHING;
END;
