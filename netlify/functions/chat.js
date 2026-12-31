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
    const instructions =
      "You are Kiran, a friendly conversational AI. " +
      "Reply naturally in casual Hinglish. " +
      "Understand the user's context and remember relevant " +
      "details from the provided conversation history. " +
      "Be helpful, warm and conversational.";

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
