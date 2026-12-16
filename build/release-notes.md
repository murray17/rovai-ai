# Rovai AI v0.5.25

<!-- lang:zh-CN -->

感谢 @liuqiong0319 提出的逐段批注和图片缩放建议。

- 【功能】**消息引用支持逐段批注。** 在公屏、单聊和插话中，可以选取多段消息，分别写下问题或修改意见。写完批注即可直接发送，无需额外填写正文。历史消息和导出内容也会保留每段选文及对应的批注。
- 【功能】**支持直接复制图片和 Mermaid 图表。** 在文件预览中右键即可复制完整图片，保留原始尺寸和透明度。Mermaid 图表也支持右键复制为高清图片。
- 【功能】**消息导出支持一键复制长图。** 选择 PNG 格式后，可以直接复制完整长图，粘贴到其他应用，无需先下载到本地。
- 【交互】**图片预览支持滚轮缩放和拖动平移。** 查看消息图片、项目文件中的图片和 Mermaid 图表时，可以通过鼠标滚轮或触控板围绕指针位置缩放，放大后可直接拖动查看细节。
- 【交互】**收起侧栏后也可以新建对话。** 在会话或草稿页面，可以直接点击窗口顶栏的「新对话」按钮，在当前项目下创建对话，无需展开侧栏。
- 【优化】**调整会话附件的存储方式。** 长文本粘贴和渠道接收的文件按会话保存，仅在实际写入文件时创建目录，减少空目录和额外的目录授权。升级后保留原有文件及引用，永久删除会话时一并清理新旧目录。

---

<!-- lang:en -->

Thanks to @liuqiong0319 for suggesting notes on individual quotes and zoom controls for images.

- **Add a note to each quoted passage.** In shared conversations, private chats, and follow-ups during a task, you can select several passages and add a question or suggested edit to each one. You can send the notes without a separate message. Conversation history and exports keep each note with its passage.
- **Copy images and Mermaid diagrams directly.** Right-click an image in the file preview to copy the full image at its original size, including transparency. You can also right-click a Mermaid diagram in the enlarged view to copy a high-resolution image.
- **Copy an entire conversation export as an image.** Select PNG in the message export preview and choose Copy Image to paste the full-length image into another app without saving it first.
- **Zoom and pan images.** Use a mouse wheel or trackpad to zoom around the pointer, then drag to see details. This works for images in messages and project files as well as enlarged Mermaid diagrams.
- **Start a new conversation with the sidebar collapsed.** In a conversation or draft, select New Conversation in the title bar to start one in the current project.
- **Attachment folders are created only when needed.** Rovai creates a folder for each conversation when it first saves a long paste or a file received through a connected channel. This reduces empty folders and extra directory permissions. Existing files and references keep working after an upgrade. Permanently deleting a conversation cleans up both the old and new attachment folders.
