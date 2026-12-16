const chosenMime = selectSupportedMimeType();
    const options: MediaRecorderOptions = {
      audioBitsPerSecond: 12000,
    };
    if (chosenMime) {
      options.mimeType = chosenMime;
    }

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, options);
    } catch {
      try {
        recorder = new MediaRecorder(stream, { audioBitsPerSecond: 12000 });
      } catch {
        recorder = new MediaRecorder(stream);
      }
    }
