// ============================================================
// БЛОК ИНИЦИАЛИЗАЦИИ ГЛОБАЛЬНЫХ ПЕРЕМЕННЫХ
// Здесь объявляются все переменные, используемые в приложении
// ============================================================

// Словарь для хранения назначенных цветов рамок по классу объекта
var bounding_box_colors = {};

// Текущий порог уверенности модели (по умолчанию 60%)
var user_confidence = 0.6;

// Палитра цветов для рамок — каждому классу объекта назначается уникальный цвет
var color_choices = [
  "#C7FC00",
  "#FF00FF",
  "#8622FF",
  "#FE0056",
  "#00FFCE",
  "#FF8000",
  "#00B7EB",
  "#FFFF00",
  "#0E7AFE",
  "#FFABAB",
  "#0000FF",
  "#CCCCCC",
];

// Флаг: был ли холст уже инициализирован и выровнен по видеопотоку
var canvas_painted = false;

// Получение элемента холста из DOM по его id
var canvas = document.getElementById("video_canvas");

// Получение 2D-контекста для рисования на холсте
var ctx = canvas.getContext("2d");

// Создание экземпляра движка инференса Roboflow (inferencejs)
// Именно через него загружается и запускается модель компьютерного зрения
const inferEngine = new inferencejs.InferenceEngine();

// Идентификатор воркера модели — присваивается после загрузки модели
var modelWorkerId = null;


// ============================================================
// БЛОК ОБНАРУЖЕНИЯ ОБЪЕКТОВ (основной цикл обработки кадров)
// Функция вызывается рекурсивно через requestAnimationFrame
// на каждый кадр видеопотока
// ============================================================
function detectFrame() {
  // Если модель ещё не загружена — ждём следующего кадра и повторяем попытку
  if (!modelWorkerId) return requestAnimationFrame(detectFrame);

  // Запуск инференса на текущем кадре видео через движок Roboflow
  // CVImage преобразует элемент <video> в формат, понятный модели
  inferEngine.infer(modelWorkerId, new inferencejs.CVImage(video)).then(function(predictions) {

    // Блок первичной инициализации холста (выполняется только один раз)
    if (!canvas_painted) {
      // Получаем ссылку на элемент видео из DOM
      var video_start = document.getElementById("video1");

      // Выравниваем позицию холста поверх видео
      canvas.top = video_start.top;
      canvas.left = video_start.left;
      canvas.style.top = video_start.top + "px";
      canvas.style.left = video_start.left + "px";
      canvas.style.position = "absolute";

      // Показываем видео и холст
      video_start.style.display = "block";
      canvas.style.display = "absolute";

      // Помечаем холст как инициализированный, чтобы не повторять этот блок
      canvas_painted = true;

      // Скрываем индикатор загрузки
      var loading = document.getElementById("loading");
      loading.style.display = "none";
    }

    // Запрашиваем следующий кадр для непрерывного цикла обнаружения
    requestAnimationFrame(detectFrame);

    // Очищаем холст перед отрисовкой новых рамок
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Если видеопоток активен — рисуем рамки поверх кадра
    if (video) {
      drawBoundingBoxes(predictions, ctx)
    }
  });
}


// ============================================================
// БЛОК ОТРИСОВКИ ОГРАНИЧИВАЮЩИХ РАМОК
// Для каждого предсказания модели рисует рамку и подпись
// с названием класса и уровнем уверенности
// ============================================================
function drawBoundingBoxes(predictions, ctx) {
  // Если хотите использовать предсказания для своих целей —
  // начните с этой функции (например, вывод в список, отправка на сервер и т.п.)

  for (var i = 0; i < predictions.length; i++) {
    var confidence = predictions[i].confidence;

    // Выводим текущий порог в консоль для отладки
    console.log(user_confidence)

    // Пропускаем предсказание, если его уверенность ниже порогового значения
    if (confidence < user_confidence) {
      continue
    }

    // Если цвет для данного класса уже был назначен — используем его
    if (predictions[i].class in bounding_box_colors) {
      ctx.strokeStyle = bounding_box_colors[predictions[i].class];
    } else {
      // Выбираем случайный цвет из палитры
      var color =
        color_choices[Math.floor(Math.random() * color_choices.length)];
      ctx.strokeStyle = color;

      // Удаляем использованный цвет из палитры, чтобы не повторяться
      color_choices.splice(color_choices.indexOf(color), 1);

      // Запоминаем назначенный цвет для этого класса
      bounding_box_colors[predictions[i].class] = color;
    }

    var prediction = predictions[i];

    // Вычисляем координаты верхнего левого угла рамки
    // (модель возвращает центр рамки, поэтому вычитаем половину размеров)
    var x = prediction.bbox.x - prediction.bbox.width / 2;
    var y = prediction.bbox.y - prediction.bbox.height / 2;
    var width = prediction.bbox.width;
    var height = prediction.bbox.height;

    // Рисуем прозрачную заливку внутри рамки
    ctx.rect(x, y, width, height);
    ctx.fillStyle = "rgba(0, 0, 0, 0)";
    ctx.fill();

    // Устанавливаем цвет и толщину линии рамки
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = "4";

    // Рисуем саму рамку вокруг обнаруженного объекта
    ctx.strokeRect(x, y, width, height);

    // Настраиваем шрифт и выводим подпись: название класса + % уверенности
    ctx.font = "25px Arial";
    ctx.fillText(prediction.class + " " + Math.round(confidence * 100) + "%", x, y - 10);
  }
}


// ============================================================
// БЛОК УПРАВЛЕНИЯ ВЕБОРАЗВЕДЧИКОМ (ВЕБ-КАМЕРА И ЗАПУСК МОДЕЛИ)
// Запрашивает доступ к камере, создаёт видеоэлемент,
// загружает модель и запускает цикл обнаружения
// ============================================================
function webcamInference() {
  // Показываем индикатор загрузки
  var loading = document.getElementById("loading");
  loading.style.display = "block";

  // Запрашиваем у браузера доступ к камере устройства
  // facingMode: "environment" — предпочитает заднюю камеру (на мобильных)
  navigator.mediaDevices
    .getUserMedia({ video: { facingMode: "environment" } })
    .then(function(stream) {
      // Создаём HTML-элемент <video> программно и привязываем к нему поток камеры
      video = document.createElement("video");
      video.srcObject = stream;   // Привязываем MediaStream к видеоэлементу
      video.id = "video1";

      // Скрываем видео до тех пор, пока поток не готов к воспроизведению
      video.style.display = "none";
      video.setAttribute("playsinline", "");  // Нужно для корректной работы на iOS

      // Вставляем видеоэлемент в DOM после холста
      document.getElementById("video_canvas").after(video);

      // Начинаем воспроизведение сразу после загрузки метаданных потока
      video.onloadedmetadata = function() {
        video.play();
      }

      // После начала воспроизведения задаём размеры видео и холста
      video.onplay = function() {
        height = video.videoHeight;
        width = video.videoWidth;

        // Устанавливаем фактические размеры видеоэлемента
        video.width = width;
        video.height = height;

        // Задаём отображаемые размеры (640×480 пикселей)
        video.style.width = 640 + "px";
        video.style.height = 480 + "px";

        // Синхронизируем размеры холста с видео
        canvas.style.width = 640 + "px";
        canvas.style.height = 480 + "px";
        canvas.width = width;
        canvas.height = height;

        // Делаем холст видимым
        document.getElementById("video_canvas").style.display = "block";
      };

      // Устанавливаем масштаб 1:1 для контекста холста
      ctx.scale(1, 1);

      // Загружаем модель Roboflow через движок инференса:
      // MODEL_NAME и MODEL_VERSION заданы в index.html,
      // publishable_key — публичный ключ API Roboflow
      // scoreThreshold — минимальный порог уверенности для фильтрации предсказаний
      inferEngine.startWorker(MODEL_NAME, MODEL_VERSION, publishable_key, [{ scoreThreshold: CONFIDENCE_THRESHOLD }])
        .then((id) => {
          // Сохраняем идентификатор воркера для последующих вызовов infer()
          modelWorkerId = id;

          // Запускаем основной цикл обнаружения объектов
          detectFrame();
        });
    })
    .catch(function(err) {
      // Выводим ошибку в консоль (например, если пользователь отказал в доступе к камере)
      console.log(err);
    });
}


// ============================================================
// БЛОК УПРАВЛЕНИЯ ПОРОГОМ УВЕРЕННОСТИ
// Считывает значение ползунка и обновляет порог фильтрации
// ============================================================
function changeConfidence () {
  // Преобразуем значение ползунка (1–100) в долю (0.01–1.00)
  user_confidence = document.getElementById("confidence").value / 100;
}

// Навешиваем обработчик события на ползунок: при каждом изменении вызываем changeConfidence
document.getElementById("confidence").addEventListener("input", changeConfidence);


// ============================================================
// БЛОК ЗАПУСКА ПРИЛОЖЕНИЯ
// Точка входа — вызывается автоматически при загрузке страницы
// ============================================================
webcamInference();
