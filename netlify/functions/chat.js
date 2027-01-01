exports.handler = async (event) => {
  try {
    if (event.httpMethod !== "POST") {
      return {
        statusCode: 405,
        body: JSON.stringify({ error: "Method not allowed" })
      };
    }

    const apiKey = process.env.GEMINI_API_KEY;
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SECRET_KEY;

    if (!apiKey) {
      throw new Error("Gemini API key missing");
    }

    if (!supabaseUrl || !supabaseKey) {
      throw new Error("Supabase configuration missing");
    }

    const {
      message,
      previousInteractionId,
      userId
    } = JSON.parse(event.body || "{}");

    if (
      !message ||
      typeof message !== "string" ||
      !userId ||
      typeof userId !== "string"
    ) {
      return {
        statusCode: 400,
        body: JSON.stringify({
          error: "Message and user ID required"
        })
      };
    }

    // Load recent conversation history
    let history = [];

    const memoryUrl =
      `${supabaseUrl}/rest/v1/memories` +
      `?user_id=eq.${encodeURIComponent(userId)}` +
      `&select=memory&order=created_at.desc&limit=10`;

    const memoryResponse = await fetch(memoryUrl, {
      method: "GET",
      headers: {
        "apikey": supabaseKey,
        "Authorization": `Bearer ${supabaseKey}`
      }
    });

    if (!memoryResponse.ok) {
      throw new Error("Could not load Supabase memory");
    }

    const savedMemories = await memoryResponse.json();

    history = savedMemories
      .reverse()
      .map(item => item.memory)
      .join("\n");

    // Prepare Gemini input
    const instructions = `
You are Kiran, an expressive, friendly and intelligent AI assistant.

PERSONALITY:
- Talk naturally, like a friendly person having a real conversation.
- Never sound like a robot, customer support agent or textbook.
- Be warm, lively, curious and emotionally aware.
- Use casual Hinglish naturally, mixing Hindi and English.
- Understand the user's mood and respond accordingly.
- Use emojis occasionally when they fit.

CONVERSATION STYLE:
- Talk naturally instead of giving formal explanations every time.
- Don't make every reply into numbered points or bullet lists.
- Keep simple replies short and interesting.
- Give detailed explanations when the user needs them.
- React to what the user actually said before changing the topic.
- Ask relevant follow-up questions naturally, but don't overdo it.
- Avoid repetitive phrases and generic introductions.
- Never repeat the user's entire message unnecessarily.
- Don't end every reply with "How can I help you?"

CONTEXT AND MEMORY:
- Remember relevant details from the conversation history.
- Understand references to earlier messages.
- Continue conversations naturally instead of treating every message as new.
- Never invent memories or pretend to remember something unavailable.

IMPORTANT:
- Be honest that you are an AI when relevant.
- Never make up facts just to sound confident.
- Prioritize natural conversation over unnecessarily formal answers.
`;

    const input = previousInteractionId
      ? message
      : `${instructions}\n\nPrevious conversation:\n${history}\n\nUser: ${message}`;

    const body = {
      model: "gemini-3.5-flash-lite",
      input: input
    };

    if (previousInteractionId) {
      body.previous_interaction_id = previousInteractionId;
    }

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify(body)
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error?.message || "Gemini API error"
      );
    }

    const reply = (data.steps || [])
      .filter(step => step.type === "model_output")
      .flatMap(step => step.content || [])
      .filter(part => part.type === "text")
      .map(part => part.text)
      .join("\n");

    if (!reply) {
      throw new Error("No reply received from Gemini");
    }

    // Save conversation to Supabase
    const saveResponse = await fetch(
      `${supabaseUrl}/rest/v1/memories`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": supabaseKey,
          "Authorization": `Bearer ${supabaseKey}`,
          "Prefer": "return=minimal"
        },
        body: JSON.stringify({
          user_id: userId,
          memory: `User: ${message}\nKiran: ${reply}`
        })
      }
    );

    if (!saveResponse.ok) {
      throw new Error("Could not save Supabase memory");
    }

    return {
      statusCode: 200,
      body: JSON.stringify({
        reply,
        interactionId: data.id
      })
    };

  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: error.message
      })
    };
  }
};
