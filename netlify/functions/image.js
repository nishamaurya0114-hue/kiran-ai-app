exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "POST only" })
    };
  }

  try {
    const { prompt } = JSON.parse(event.body || "{}");

    if (
      typeof prompt !== "string" ||
      !prompt.trim() ||
      prompt.length > 2048
    ) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Invalid prompt" })
      };
    }

    const secret = process.env.KIRAN_IMAGE_SECRET;

    if (!secret) {
      throw new Error("Image secret is missing");
    }

    const response = await fetch(
      "https://kiran-image-api.nishamaurya0114.workers.dev",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${secret}`
        },
        body: JSON.stringify({ prompt: prompt.trim() })
      }
    );

    const data = await response.json();

    return {
      statusCode: response.status,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    };

  } catch (error) {
    console.error("Kiran image error:", error);

    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        error: "Image generation failed"
      })
    };
  }
};
