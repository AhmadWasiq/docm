import { useState, useEffect } from 'react';

// Augment the Window interface to inform TypeScript about window.p5
declare global {
  interface Window {
    p5: any; // Use 'any' for simplicity with globally injected scripts
  }
}

const P5_SCRIPT_ID = 'p5-script';
const P5_SOUND_SCRIPT_ID = 'p5-sound-script';
const P5_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/p5.js/1.9.4/p5.min.js';
const P5_SOUND_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/p5.js/1.9.4/addons/p5.sound.min.js';

// Simple check if scripts might already be loaded globally
const checkScriptsLoaded = () => {
  return !!(window.p5 && window.p5.SoundFile); // Check for p5 and a p5.sound specific property
};

const useP5Script = (): boolean => {
  const [isLoaded, setIsLoaded] = useState<boolean>(checkScriptsLoaded());

  useEffect(() => {
    if (isLoaded) return; // Already loaded

    let p5Script = document.getElementById(P5_SCRIPT_ID) as HTMLScriptElement | null;
    let p5SoundScript = document.getElementById(P5_SOUND_SCRIPT_ID) as HTMLScriptElement | null;
    let scriptsAdded = false;

    const handleSoundLoad = () => {
      console.log('p5.sound script loaded.');
      setIsLoaded(true);
    };

    const handleP5Load = () => {
      console.log('p5 core script loaded. Loading sound script...');
      if (!p5SoundScript) {
        p5SoundScript = document.createElement('script');
        p5SoundScript.id = P5_SOUND_SCRIPT_ID;
        p5SoundScript.src = P5_SOUND_SRC;
        p5SoundScript.async = true;
        p5SoundScript.onload = handleSoundLoad;
        p5SoundScript.onerror = () => console.error('Failed to load p5.sound script.');
        document.body.appendChild(p5SoundScript);
      } else if (checkScriptsLoaded()) {
        // If sound script was already there and p5 is now ready
        handleSoundLoad();
      }
    };

    if (!p5Script) {
      p5Script = document.createElement('script');
      p5Script.id = P5_SCRIPT_ID;
      p5Script.src = P5_SRC;
      p5Script.async = true; // Load async
      p5Script.onload = handleP5Load;
      p5Script.onerror = () => console.error('Failed to load p5 core script.');
      document.body.appendChild(p5Script);
      scriptsAdded = true;
    } else if (!checkScriptsLoaded()) {
        // p5 script exists but maybe didn't load fully or sound isn't ready
        // Re-attach load handler for p5, which will then try to load sound
        console.warn("p5 script found but might not be fully initialized, re-attaching load handler.")
        p5Script.addEventListener('load', handleP5Load);
        // Also check if it's already loaded but sound isn't
        if (window.p5 && !window.p5.SoundFile && !p5SoundScript) {
            handleP5Load(); // Manually trigger sound load if p5 is there but sound isn't
        }
    } else {
        // Both scripts likely exist and are loaded
        setIsLoaded(true);
    }


    return () => {
      // Optional: Cleanup script tags on unmount if needed, but often left for performance
      // Be careful if removing - other components might rely on them.
      // For now, we don't remove them.
      // Cleanup event listeners if added
      if (p5Script && scriptsAdded) {
           p5Script.removeEventListener('load', handleP5Load);
      }
       if (p5SoundScript && scriptsAdded) {
           p5SoundScript.removeEventListener('load', handleSoundLoad);
       }
    };
  }, [isLoaded]); // Rerun effect if isLoaded changes (e.g. from false to true)

  return isLoaded;
};

export default useP5Script; 