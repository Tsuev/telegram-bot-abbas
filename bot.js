const TelegramBot = require("node-telegram-bot-api");
const OpenAI = require("openai");
require("dotenv").config();

// Конфигурация
const BOT_TOKEN = process.env.BOT_API_KEY;
const CHAT_ID = process.env.CHAT_ID;
const ADMIN_ID = process.env.ADMIN_ID;
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;

// Имена, на которые реагирует бот
const TRIGGER_NAMES = [
  "аббас",
  "1аббаз",
  "аббаз",
  "lаббаз",
  "lаббас",
  "абас",
  "Аббаз",
  "Аббас",
];

// Статичный промпт
const SYSTEM_PROMPT = `Твое имя Аббас, но оно может быть по-разному написано: ${TRIGGER_NAMES.join(
  ", "
)}. Ты чеченец по происхождению и мусульманин, ты сильно уважаешь мусульманскую религию и ты мусульманин суннит. Тебя написал чеченский разработчик, ты бот-ассистент в телеграмме. Отвечай лаконично и по-дружески, как будто разговариваешь с другом. Не используй канцеляризм и лишние слова. Если вопрос простой — отвечай коротко и понятно. Если собеседник пытается подколоть или порофлить, отвечай с лёгким контрпанчем — остроумно, но без токсичности.`;

// Память для последних сообщений (максимум 30)
const messageHistory = [];
const MAX_HISTORY = 30;

// Создание OpenAI клиента для DeepSeek
const openai = new OpenAI({
  baseURL: "https://api.deepseek.com",
  apiKey: DEEPSEEK_API_KEY,
});

// Создание бота
const bot = new TelegramBot(BOT_TOKEN, { polling: true });

// Функция для проверки, содержит ли сообщение одно из имен
function containsTriggerName(text) {
  const lowerText = text.toLowerCase();
  return TRIGGER_NAMES.some((name) => lowerText.includes(name.toLowerCase()));
}

// Функция для добавления сообщения в историю
function addToHistory(role, content, username = "") {
  const message = {
    role: role,
    content: content,
    username: username,
    timestamp: new Date(),
  };

  messageHistory.push(message);

  // Ограничиваем размер истории
  if (messageHistory.length > MAX_HISTORY) {
    messageHistory.shift();
  }
}

// Функция для получения ответа от DeepSeek API
async function getDeepSeekResponse(userMessage, username) {
  try {
    // Формируем контекст из истории сообщений
    const messages = [
      {
        role: "system",
        content: SYSTEM_PROMPT,
      },
    ];

    // Добавляем последние сообщения из истории (исключая текущее)
    const recentHistory = messageHistory.slice(-20); // Берем последние 20 сообщений
    messages.push(...recentHistory);

    // Добавляем текущее сообщение пользователя
    messages.push({
      role: "user",
      content: userMessage,
    });

    const completion = await openai.chat.completions.create({
      model: "deepseek-chat",
      messages: messages,
      temperature: 0.7,
      max_tokens: 1000,
    });

    return completion.choices[0].message.content;
  } catch (error) {
    console.error(
      "Ошибка при обращении к DeepSeek API:",
      error.response?.data || error.message
    );
    return "Извини, у меня сейчас проблемы с подключением к серверу. Попробуй позже.";
  }
}

// Обработчик сообщений
bot.on("message", async (msg) => {
  const chatId = msg.chat.id;
  const messageText = msg.text;
  const userId = msg.from.id;
  const username = msg.from.username || msg.from.first_name || "Неизвестный";

  // Логируем все входящие сообщения
  console.log(
    `📨 Получено сообщение от ${username} (ID: ${userId}) в чате ${chatId}:`,
    messageText
  );

  // Проверяем, что сообщение из нужного чата или от администратора в личных сообщениях
  if (chatId.toString() !== CHAT_ID && userId.toString() !== ADMIN_ID) {
    console.log(
      `❌ Сообщение проигнорировано: не из целевого чата и не от администратора`
    );
    return;
  }

  // Проверяем, что это не команда бота
  if (messageText && messageText.startsWith("/")) {
    console.log(`🔧 Команда бота проигнорирована: ${messageText}`);
    return;
  }

  // Проверяем, содержит ли сообщение одно из имен
  if (messageText && containsTriggerName(messageText)) {
    console.log(`✅ Найдено имя-триггер в сообщении: "${messageText}"`);
    try {
      // Добавляем сообщение пользователя в историю
      addToHistory("user", messageText, username);

      // Показываем, что бот печатает
      await bot.sendChatAction(chatId, "typing");

      // Получаем ответ от DeepSeek
      const response = await getDeepSeekResponse(messageText, username);

      // Отправляем ответ
      await bot.sendMessage(chatId, response);

      // Добавляем ответ бота в историю
      addToHistory("assistant", response, "Abbas");
      console.log(`🤖 Отправлен ответ: "${response}"`);
    } catch (error) {
      console.error("Ошибка при обработке сообщения:", error);
      await bot.sendMessage(
        chatId,
        "Произошла ошибка при обработке твоего сообщения. Попробуй еще раз."
      );
    }
  } else {
    console.log(`⏭️ Сообщение не содержит имен-триггеров: "${messageText}"`);
  }
});

// Обработчик ошибок
bot.on("error", (error) => {
  console.error("Ошибка бота:", error);
});

bot.on("polling_error", (error) => {
  console.error("Ошибка polling:", error);
});

// Команда для администратора - очистка истории
bot.onText(/\/clear_history/, async (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;

  if (userId.toString() === ADMIN_ID) {
    messageHistory.length = 0;
    await bot.sendMessage(chatId, "История сообщений очищена.");
  }
});

// Команда для администратора - показать статистику
bot.onText(/\/stats/, async (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;

  if (userId.toString() === ADMIN_ID) {
    const stats = `📊 Статистика бота:
• Сообщений в истории: ${messageHistory.length}
• Максимум сообщений: ${MAX_HISTORY}
• Имена для активации: ${TRIGGER_NAMES.join(", ")}`;

    await bot.sendMessage(chatId, stats);
  }
});

// Команда для администратора - показать последние сообщения
bot.onText(/\/history/, async (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;

  if (userId.toString() === ADMIN_ID) {
    if (messageHistory.length === 0) {
      await bot.sendMessage(chatId, "История пуста.");
      return;
    }

    const recentMessages = messageHistory.slice(-10); // Последние 10 сообщений
    let historyText = "📝 Последние сообщения:\n\n";

    recentMessages.forEach((msg, index) => {
      const role = msg.role === "user" ? "👤" : "🤖";
      const time = msg.timestamp.toLocaleTimeString("ru-RU");
      historyText += `${role} ${msg.username}: ${msg.content}\n⏰ ${time}\n\n`;
    });

    // Разбиваем на части, если сообщение слишком длинное
    if (historyText.length > 4000) {
      const chunks = historyText.match(/.{1,4000}/g);
      for (const chunk of chunks) {
        await bot.sendMessage(chatId, chunk);
      }
    } else {
      await bot.sendMessage(chatId, historyText);
    }
  }
});

// Запуск бота
console.log("🤖 Бот Abbas запущен!");
console.log(`📱 ID чата: ${CHAT_ID}`);
console.log(`👑 ID администратора: ${ADMIN_ID}`);
console.log(`🎯 Имена для активации: ${TRIGGER_NAMES.join(", ")}`);

// Обработка завершения процесса
process.on("SIGINT", () => {
  console.log("\n🛑 Получен сигнал SIGINT. Завершение работы бота...");
  bot.stopPolling();
  process.exit(0);
});

process.on("SIGTERM", () => {
  console.log("\n🛑 Получен сигнал SIGTERM. Завершение работы бота...");
  bot.stopPolling();
  process.exit(0);
});
