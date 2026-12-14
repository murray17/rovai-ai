//! Owns connected-component completion, with the production SQL and a minimal relational fixture.
use rusqlite::{Connection, params};

#[test]
fn round_waits_for_all_inputs_fanout_and_transitive_deliveries_without_merging_a_camp() {
    let db = Connection::open_in_memory().unwrap();
    db.execute_batch("CREATE TABLE notification_preference(singleton INTEGER); CREATE TABLE camp(id TEXT PRIMARY KEY);
      CREATE TABLE agent_run(id TEXT PRIMARY KEY,camp_id TEXT,invocation_kind TEXT,status TEXT);
      CREATE TABLE camp_message(id TEXT PRIMARY KEY,camp_id TEXT,sequence INTEGER,author_type TEXT,source_agent_run_id TEXT,tombstoned_at TEXT);
      CREATE TABLE agent_run_input(agent_run_id TEXT,message_id TEXT);
      CREATE TABLE camp_message_delivery(message_id TEXT,claimed_agent_run_id TEXT,status TEXT);
      CREATE TABLE event_log(entity_type TEXT,event_type TEXT,entity_id TEXT);
      INSERT INTO camp VALUES('camp');").unwrap();
    db.execute_batch(include_str!("notification_model_schema.sql"))
        .unwrap();
    let tx = db.unchecked_transaction().unwrap();
    tx.execute_batch("ALTER TABLE camp_message ADD COLUMN origin_camp_id TEXT; INSERT INTO camp VALUES('other');").unwrap();
    crate::db::rewrite_notification_round_triggers(&tx, false).unwrap();
    tx.commit().unwrap();
    let publish = |id: &str, author: &str, run: Option<&str>| {
        db.execute("INSERT INTO camp_message VALUES(?1,'camp',(SELECT count(*)+1 FROM camp_message),?2,?3,NULL,NULL)",params![id,author,run]).unwrap();
        db.execute(
            "INSERT INTO event_log VALUES('camp_message','camp_message.sent',?1)",
            [id],
        )
        .unwrap();
    };
    let claim = |run: &str, inputs: &[&str]| {
        db.execute(
            "INSERT INTO agent_run SELECT ?1,camp_id,'batch','running' FROM camp_message WHERE id=?2",
            [run, inputs[0]],
        )
        .unwrap();
        for input in inputs {
            db.execute(
                "INSERT INTO agent_run_input VALUES(?1,?2)",
                params![run, input],
            )
            .unwrap();
            db.execute(
                "INSERT INTO camp_message_delivery VALUES(?1,?2,'claimed')",
                params![input, run],
            )
            .unwrap();
        }
    };
    let finish = |run: &str, status: &str| {
        db.execute(
            "UPDATE agent_run SET status=?2 WHERE id=?1",
            params![run, status],
        )
        .unwrap();
        db.execute(
            "UPDATE camp_message_delivery SET status='settled' WHERE claimed_agent_run_id=?1",
            [run],
        )
        .unwrap();
    };
    let count = || {
        db.query_row("SELECT count(*) FROM notification_round", [], |r| {
            r.get::<_, i64>(0)
        })
        .unwrap()
    };
    publish("u1", "user", None);
    publish("u2", "external_principal", None);
    claim("a", &["u1", "u2"]);
    claim("b", &["u1"]);
    publish("a2a", "agent", Some("a"));
    db.execute(
        "INSERT INTO camp_message_delivery VALUES('a2a',NULL,'waiting')",
        [],
    )
    .unwrap();
    finish("a", "succeeded");
    finish("b", "succeeded");
    assert_eq!(
        count(),
        0,
        "waiting A2A is part of the chain even before it has a Run"
    );
    publish("unrelated", "user", None);
    claim("unrelated-run", &["unrelated"]);
    finish("unrelated-run", "succeeded");
    assert_eq!(count(), 1, "same Camp is not a causal edge");
    publish("u3", "user", None);
    claim("c", &["a2a", "u3"]);
    db.execute(
        "DELETE FROM camp_message_delivery WHERE claimed_agent_run_id IS NULL",
        [],
    )
    .unwrap();
    finish("c", "succeeded");
    assert_eq!(count(), 2, "co-claimed roots and fanout merge transitively");
    let runs: String = db
        .query_row(
            "SELECT run_ids_json FROM notification_round WHERE id='u1'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(
        serde_json::from_str::<Vec<String>>(&runs).unwrap(),
        ["a", "b", "c"]
    );
    finish("c", "succeeded");
    db.execute(
        "INSERT INTO event_log VALUES('camp_message','camp_message.public_a2a_sent','a2a')",
        [],
    )
    .unwrap();
    assert_eq!(
        count(),
        2,
        "replayed terminal/publication writes do not duplicate rounds"
    );
    for state in ["failed", "cancelled", "waiting", "queued"] {
        let root = format!("root-{state}");
        publish(&root, "user", None);
        claim(state, &[&root]);
        finish(state, state);
        // A successful sibling cannot hide an unsuccessful or pending branch.
        let sibling = format!("sibling-{state}");
        claim(&sibling, &[&root]);
        finish(&sibling, "succeeded");
    }
    assert_eq!(count(), 2, "all branches must succeed");

    let cross = |id: &str, source_run: &str| {
        db.execute(
            "INSERT INTO camp_message SELECT ?1,CASE camp_id WHEN 'camp' THEN 'other' ELSE 'camp' END,
               (SELECT count(*)+1 FROM camp_message),'agent',id,NULL,camp_id FROM agent_run WHERE id=?2",
            [id, source_run],
        ).unwrap();
        db.execute(
            "INSERT INTO event_log VALUES('camp_message','camp_message.sent',?1)",
            [id],
        )
        .unwrap();
    };
    let assert_round = |root: &str, camp: &str, expected_count| {
        assert_eq!(count(), expected_count, "round for {root}");
        let actual: String = db
            .query_row(
                "SELECT camp_id FROM notification_round WHERE id=?1",
                [root],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(actual, camp);
    };
    let previous = count();
    publish("user-question", "user", None);
    claim("ask", &["user-question"]);
    cross("question", "ask");
    claim("answer", &["question"]);
    finish("ask", "succeeded");
    assert_round("user-question", "camp", previous + 1);
    publish("user-steer", "user", None);
    claim("active", &["user-steer"]);
    cross("reply", "answer");
    cross("another-reply", "answer");
    cross("steered-reply", "answer");
    cross("forward-ack-first", "answer");
    cross("forward-run-first", "answer");
    cross("steer-first", "answer");
    cross("queue-first", "answer");
    claim("summarize", &["reply"]);
    finish("answer", "succeeded");
    assert_round("question", "other", previous + 2);
    finish("summarize", "succeeded");
    assert_round("reply", "camp", previous + 3);

    // The user root wins even if the incoming message sorts first.
    publish("user-mixed", "user", None);
    claim("mixed", &["another-reply", "user-mixed"]);
    finish("mixed", "succeeded");
    assert_round("user-mixed", "camp", previous + 4);

    // A Steer is acknowledged on the existing Run without an initial input row.
    let steer = |message: &str| {
        db.execute(
            "INSERT INTO camp_message_delivery VALUES(?1,'active','claimed')",
            [message],
        )
        .unwrap();
    };
    let acknowledge = |message: &str| {
        db.execute(
            "UPDATE camp_message_delivery SET status='settled' WHERE message_id=?1",
            [message],
        )
        .unwrap();
    };
    steer("steered-reply");
    acknowledge("steered-reply");
    publish("user-only-steer", "user", None);
    steer("user-only-steer");
    acknowledge("user-only-steer");
    assert_eq!(count(), previous + 4);

    // Y forwards only by Steer. X can acknowledge while its own Run is still active.
    publish("local-ack-first", "user", None);
    publish("local-run-first", "user", None);
    for (root, ack_first) in [
        ("forward-ack-first", true),
        ("forward-run-first", false),
        ("local-ack-first", true),
        ("local-run-first", false),
    ] {
        let before = count();
        let y = format!("y-{root}");
        let message = format!("steer-{root}");
        claim(&y, &[root]);
        publish(&message, "agent", Some(&y));
        steer(&message);
        if ack_first {
            acknowledge(&message);
            assert_eq!(count(), before);
            finish(&y, "succeeded");
        } else {
            finish(&y, "succeeded");
            assert_eq!(count(), before);
            acknowledge(&message);
        }
        assert_round(root, "camp", before + 1);
    }
    let before = count();
    finish("active", "succeeded");
    assert_round("user-steer", "camp", before + 1);

    // The same reply steers X's current Run and starts Y's own batch.
    for reply in ["steer-first", "queue-first"] {
        let before = count();
        let user = format!("user-{reply}");
        let x = format!("x-{reply}");
        let y = format!("y-{reply}");
        publish(&user, "user", None);
        claim(&x, &[&user]);
        db.execute(
            "INSERT INTO camp_message_delivery VALUES(?1,?2,'claimed')",
            params![reply, x],
        )
        .unwrap();
        claim(&y, &[reply]);
        if reply == "steer-first" {
            finish(&x, "succeeded");
            assert_round(&user, "camp", before + 1);
            finish(&y, "succeeded");
        } else {
            finish(&y, "succeeded");
            assert_eq!(count(), before, "Y still waits for the steered Delivery");
            finish(&x, "succeeded");
        }
        assert_round(&user, "camp", before + 2);
        assert_round(reply, "camp", before + 2);
    }

    // Count only Delivery probes, after the 16 Run terminal probes have fired.
    let before = count();
    publish("fanout", "user", None);
    for i in 0..16 {
        claim(&format!("fanout-{i}"), &["fanout"]);
    }
    db.execute_batch(
        "UPDATE agent_run SET status='succeeded' WHERE id LIKE 'fanout-%';
         CREATE TEMP TABLE fanout_probes(run_id TEXT);
         CREATE TEMP TRIGGER count_fanout_probes BEFORE INSERT ON notification_round_probe
         BEGIN INSERT INTO fanout_probes VALUES(NEW.agent_run_id); END;
         UPDATE camp_message_delivery SET status='settled' WHERE message_id='fanout';",
    )
    .unwrap();
    let probes: (i64, i64) = db
        .query_row(
            "SELECT count(*), count(DISTINCT run_id) FROM fanout_probes",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();
    assert_eq!(probes, (16, 16), "one probe per ordinary Delivery");
    assert_round("fanout", "camp", before + 1);
    assert_eq!(
        db.query_row("SELECT count(*) FROM notification_round_probe", [], |r| r
            .get::<_, i64>(
            0
        ))
        .unwrap(),
        0
    );
}
