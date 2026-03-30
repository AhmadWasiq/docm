// audio-processor.js
// AudioWorklet processor for handling real-time audio processing

class AudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bufferSize = 4096; // Match buffer size with ScriptProcessorNode
    this.buffer = new Float32Array(this.bufferSize);
    this.bufferIndex = 0;
  }

  process(inputs, outputs, parameters) {
    // Get the first input channel
    const input = inputs[0][0];
    
    if (!input) return true;
    
    // Fill the buffer with the input samples
    for (let i = 0; i < input.length; i++) {
      this.buffer[this.bufferIndex++] = input[i];
      
      // When the buffer is full, send it to the main thread
      if (this.bufferIndex >= this.bufferSize) {
        // Convert to 16-bit PCM
        const pcmData = new Int16Array(this.bufferSize);
        for (let j = 0; j < this.bufferSize; j++) {
          pcmData[j] = Math.max(-32768, Math.min(32767, Math.floor(this.buffer[j] * 32767)));
        }
        
        // Send the buffer to the main thread
        this.port.postMessage({
          buffer: pcmData.buffer
        }, [pcmData.buffer]);
        
        // Reset the buffer
        this.buffer = new Float32Array(this.bufferSize);
        this.bufferIndex = 0;
      }
    }
    
    // Return true to keep the processor alive
    return true;
  }
}

// Register the processor
registerProcessor('audio-processor', AudioProcessor); 