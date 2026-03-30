// app/src/workers/audioProcessor.js

// This AudioWorkletProcessor receives raw audio data (Float32Array),
// converts it to 16-bit PCM (Int16Array), and sends it back to the main thread.
class AudioProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    // Buffer size can be adjusted if needed, but often default (128 frames) works well.
    this.bufferSize = options?.processorOptions?.bufferSize || 128; 
    this._buffer = new Float32Array(this.bufferSize);
    this._bufferPos = 0;
    console.log('AudioProcessor initialized in worklet.');
  }

  // Convert Float32Array audio data to Int16Array (16-bit PCM)
  static float32ToInt16(buffer) {
    let l = buffer.length;
    const buf = new Int16Array(l);
    while (l--) {
      // Clamp and convert to 16-bit PCM range (-32768 to 32767)
      buf[l] = Math.min(1, buffer[l]) * 0x7FFF; 
    }
    return buf.buffer; // Return the underlying ArrayBuffer
  }

  process(inputs, outputs, parameters) {
    // We expect a single input, mono channel
    const inputChannel = inputs[0]?.[0];

    if (inputChannel) {
      // Send the raw Float32 data directly for now, conversion can happen on main thread or here
      // For simplicity here, let's send the Float32Array's buffer
       this.port.postMessage(inputChannel.buffer);


      // --- Alternative: Convert to Int16 PCM in the worklet ---
      // // Process the input buffer chunk by chunk
      // for (let i = 0; i < inputChannel.length; i++) {
      //   this._buffer[this._bufferPos++] = inputChannel[i];

      //   // When buffer is full, process and send it
      //   if (this._bufferPos === this.bufferSize) {
      //     const int16Buffer = AudioProcessor.float32ToInt16(this._buffer);
      //     // Send the ArrayBuffer back to the main thread
      //     this.port.postMessage(int16Buffer, [int16Buffer]); 
      //     this._bufferPos = 0; // Reset buffer position
      //   }
      // }
       // --- End Alternative ---

    }

    // Return true to keep the processor alive
    return true; 
  }
}

registerProcessor('audio-processor', AudioProcessor); 