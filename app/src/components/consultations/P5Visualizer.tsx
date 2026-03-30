import React, { useRef, useEffect, useState } from 'react';
// Import only types for p5
import type p5 from 'p5';
// Remove direct p5 imports
// import p5 from 'p5';
// import 'p5/lib/addons/p5.sound';
import useP5Script from '@/hooks/useP5Script'; // Import the new hook

interface P5VisualizerProps {
  mediaStream: MediaStream | null;
  width: number;
  height: number;
}

// Helper function to parse HSL string and convert to Hex
function hslToHex(hslString: string): string {
  const match = hslString.match(/(\d+)\s+(\d+)%\s+(\d+)%/);
  if (!match) return '#000000'; // Default to black if parse fails
  
  let h = parseInt(match[1], 10);
  let s = parseInt(match[2], 10) / 100;
  let l = parseInt(match[3], 10) / 100;

  let c = (1 - Math.abs(2 * l - 1)) * s;
  let x = c * (1 - Math.abs((h / 60) % 2 - 1));
  let m = l - c / 2;
  let r = 0, g = 0, b = 0;

  if (0 <= h && h < 60) {
    r = c; g = x; b = 0;
  } else if (60 <= h && h < 120) {
    r = x; g = c; b = 0;
  } else if (120 <= h && h < 180) {
    r = 0; g = c; b = x;
  } else if (180 <= h && h < 240) {
    r = 0; g = x; b = c;
  } else if (240 <= h && h < 300) {
    r = x; g = 0; b = c;
  } else if (300 <= h && h < 360) {
    r = c; g = 0; b = x;
  }
  
  r = Math.round((r + m) * 255);
  g = Math.round((g + m) * 255);
  b = Math.round((b + m) * 255);

  const toHex = (c: number) => {
    const hex = c.toString(16);
    return hex.length == 1 ? "0" + hex : hex;
  };

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

const P5Visualizer: React.FC<P5VisualizerProps> = ({ mediaStream, width, height }) => {
  const sketchRef = useRef<HTMLDivElement>(null);
  const p5InstanceRef = useRef<any | null>(null);
  const fftRef = useRef<any | null>(null);
  const streamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const scriptsLoaded = useP5Script(); // Use the hook
  const [strokeColor, setStrokeColor] = useState('#000000'); // State for dynamic color

  // Effect to get theme color
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const primaryColorHSL = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
      if (primaryColorHSL) {
        setStrokeColor(hslToHex(primaryColorHSL));
      } else {
         // Fallback if CSS variable not found
         setStrokeColor('#14b8a6'); // Default to teal hex
      }
    }
  }, []); // Run once on mount, or potentially include theme context value if available

  useEffect(() => {
    // Wait for scripts and necessary props
    if (!scriptsLoaded || !mediaStream || !sketchRef.current) {
      if (mediaStream && !scriptsLoaded) {
          console.log('P5Visualizer: Waiting for p5 scripts to load...');
      }
      return;
    }

    // --- p5 Sketch Definition ---
    // @ts-ignore - Assume window.p5 is available now
    const p5 = window.p5; 
    const sketch = (p: any) => { // Use 'any' for sketch param as window.p5 type is 'any'
      p.setup = () => {
        p.createCanvas(width, height);
        p.noFill();
        // Use the dynamic stroke color from state
        p.stroke(strokeColor);
        p.strokeWeight(2);
        // Set background to transparent in setup (might not be needed if redrawn every frame)
        // p.background(0, 0, 0, 0); 

        try {
          console.log("P5 Setup: Initializing p5.sound components...");
          
          // Get the AudioContext managed by p5.sound
          // Use type assertion because TS definitions might be incomplete for p5.sound
          audioContextRef.current = p.getAudioContext() as AudioContext;
          if (!audioContextRef.current) {
            throw new Error("p5 AudioContext not available after sound addon import.");
          }

          // Create an FFT object using p5.sound
          // Access via window.p5
          fftRef.current = new p5.FFT(0.8, 1024); 

          // Create a MediaStreamAudioSourceNode from the external stream
          streamSourceRef.current = audioContextRef.current.createMediaStreamSource(mediaStream);
          
          // Set the input for the FFT directly to our MediaStream source node
          fftRef.current.setInput(streamSourceRef.current);
          
          console.log('P5 Setup Complete - MediaStream source connected to FFT');

        } catch (err) {
          console.error("Error setting up p5 sound:", err);
        }
      };

      // Update stroke color if it changes (e.g., theme switch)
      // p5 provides a windowResized function, but no direct theme change hook.
      // We might need to re-initialize p5 on theme change, or update color in draw loop.
      // For simplicity, let's update it in the draw loop for now.
      p.draw = () => {
        p.stroke(strokeColor); // Ensure stroke color is updated
        p.clear(0, 0, 0, 0);
        // p.background(0, 0); // Revert this change
        // Alternatively, use a slightly opaque background for trails if desired:
        // p.background(255, 255, 255, 10); // Example: Almost transparent white background

        if (!fftRef.current) return;

        try {
          const waveform = fftRef.current.waveform(); // Get the waveform data
          if (!waveform) return;

          p.beginShape();
          for (let i = 0; i < waveform.length; i++) {
            const x = p.map(i, 0, waveform.length, 0, p.width);
            const y = p.map(waveform[i], -1, 1, 0, p.height);
            p.vertex(x, y);
          }
          p.endShape();
        } catch(err) {
            // FFT might throw error if source disconnects suddenly
            // console.warn("Error during FFT waveform analysis:", err);
        }
      };
    };
    // --- End Sketch Definition ---

    // Create p5 instance only when scripts are ready
    console.log('Creating p5 instance (scripts loaded)');
     // @ts-ignore - Assume window.p5 is available now
    p5InstanceRef.current = new window.p5(sketch, sketchRef.current); 

    // Cleanup function
    return () => {
      console.log('Cleaning up p5 instance and audio nodes');
      if (streamSourceRef.current) {
        streamSourceRef.current.disconnect();
        streamSourceRef.current = null;
        console.log("MediaStream source disconnected.");
      }
      if (p5InstanceRef.current) {
        p5InstanceRef.current.remove();
        p5InstanceRef.current = null;
      }
      // Don't close the shared AudioContext here if p5 manages it
      // if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      //   audioContextRef.current.close(); // Closing might affect other audio
      // }
      fftRef.current = null;
      audioContextRef.current = null; // Clear ref
    };
  }, [scriptsLoaded, mediaStream, width, height, strokeColor]); // Add strokeColor dependency

  // Display loading or placeholder if scripts aren't ready yet
  if (!scriptsLoaded) {
      return <div style={{ width, height }} className="p5-visualizer-container bg-muted/20 flex items-center justify-center text-xs text-muted-foreground">Loading p5 scripts...</div>;
  }

  // Render the container for p5 to attach to once scripts are loaded
  return <div ref={sketchRef} style={{ width, height }} className="p5-visualizer-container"></div>;
};

export default P5Visualizer; 