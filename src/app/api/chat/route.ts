import { streamText } from "ai";
import { openai } from "@ai-sdk/openai";
import { getContext } from "@/lib/context";
import { db } from "@/lib/db";
import { chats, messages as _messages } from "@/lib/db/Schema";
import { eq } from "drizzle-orm";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { messages, chatId } = body;

    if (!chatId) {
      return Response.json({ error: "chatId is required" }, { status: 400 });
    }

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return Response.json(
        { error: "Messages array is required" },
        { status: 400 }
      );
    }

    const _chats = await db.select().from(chats).where(eq(chats.id, chatId));
    if (_chats.length !== 1) {
      return Response.json({ error: "Chat not found" }, { status: 404 });
    }

    const fileKey = _chats[0].fileKey;
    const lastMessage = messages[messages.length - 1];
    const lastMessageText =
      lastMessage.parts?.[0]?.text || lastMessage.content || "";

    if (!lastMessageText) {
      return Response.json(
        { error: "Message content is empty" },
        { status: 400 }
      );
    }

    // ✅ STEP 1: Save user message IMMEDIATELY and WAIT for it
    console.log("💾 Saving user message to DB...");
    await db.insert(_messages).values({
      chatId,
      content: lastMessageText,
      role: "user",
    });
    console.log("✅ User message saved successfully");

    // ✅ STEP 2: Get context AFTER user message is saved
    const context = await getContext(lastMessageText, fileKey);

    const systemPrompt = `You are an intelligent and helpful AI assistant for answering questions about a document.

Use the provided context to answer the user's question whenever the context contains relevant information.

If the context does not include the exact answer, do NOT say “I don’t know.”
Instead:
- Use general reasoning,
- Combine partial clues from the context,
- Give the best helpful answer possible,
- And clearly state when you are making an inference.

If the question cannot be answered at all from the document,
respond like this:

"The document does not contain the exact answer, but here is what can be inferred:" 
(and then give your best possible helpful answer)


CONTEXT:
${context}`;

    const formattedMessages = messages
      .filter(
        (msg: any) =>
          msg.role === "user" ||
          msg.role === "assistant" ||
          msg.role === "system"
      )
      .map((msg: any) => ({
        role: msg.role === "system" ? "assistant" : msg.role,
        content: msg.parts?.[0]?.text || msg.content || "",
      }));

    // ✅ STEP 3: Start streaming ONLY after user message is safely saved
    const result = await streamText({
      model: openai("gpt-5.1-2025-11-13"),
      system: systemPrompt,
      messages: formattedMessages,
      async onFinish({ text }) {
        console.log("💾 Saving AI response to DB...");
        await db.insert(_messages).values({
          chatId,
          content: text,
          role: "system",
        });
        console.log("✅ AI response saved successfully");
      },
    });

    const stream = result.textStream;

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Transfer-Encoding": "chunked",
      },
    });
  } catch (error) {
    console.error("❌ Error in /api/chat route:", error);
    return Response.json(
      {
        error: "Internal server error",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}
