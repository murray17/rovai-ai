import AppKit
import Foundation

struct Flavor: Codable, Equatable {
    let type: String
    let data: Data
}

struct Snapshot: Codable {
    let changeCount: Int
    let items: [[Flavor]]
}

let board = NSPasteboard.general

func snapshot() -> Snapshot {
    let revision = board.changeCount
    let items = (board.pasteboardItems ?? []).map { item in
        item.types.map { type -> Flavor in
            guard let data = item.data(forType: type) else { fatalError("Unreadable pasteboard flavor") }
            return Flavor(type: type.rawValue, data: data)
        }.sorted { $0.type < $1.type }
    }
    guard board.changeCount == revision else { fatalError("Pasteboard changed while reading") }
    return Snapshot(changeCount: revision, items: items)
}

func restore(_ saved: Snapshot) -> Bool {
    let items = saved.items.map { flavors -> NSPasteboardItem in
        let item = NSPasteboardItem()
        for flavor in flavors {
            guard item.setData(flavor.data, forType: .init(flavor.type)) else {
                fatalError("Could not prepare pasteboard flavor")
            }
        }
        return item
    }
    var revision = saved.changeCount
    for _ in 0..<3 {
        // A new copy, even one with identical text, belongs to the user.
        guard board.changeCount == revision else { return false }
        revision = board.clearContents()
        if !items.isEmpty && !board.writeObjects(items) {
            Thread.sleep(forTimeInterval: 0.1)
            continue
        }
        let restored = snapshot()
        if restored.items == saved.items { return true }
        guard restored.changeCount == revision else { return false }
        Thread.sleep(forTimeInterval: 0.1)
    }
    fatalError("Could not restore all pasteboard flavors")
}

let input = FileHandle.standardInput.readDataToEndOfFile()
if input.isEmpty {
    FileHandle.standardOutput.write(try JSONEncoder().encode(snapshot()))
} else {
    let saved = try JSONDecoder().decode(Snapshot.self, from: input)
    print(restore(saved))
}
