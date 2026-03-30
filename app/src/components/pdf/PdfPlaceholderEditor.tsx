import React, { useState, useEffect, useRef, useCallback, useMemo, memo } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

import { useToast } from '@/hooks/use-toast';
import { Loader2, Plus, Trash2, X, Save, AlertCircle, ChevronRight, ChevronLeft, MousePointer2, Info } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { Database } from '@/types/database.types';

// Import PDF.js
import * as pdfjsLib from 'pdfjs-dist';
import 'pdfjs-dist/web/pdf_viewer.css';

// Set the PDF.js worker source with fallback
try {
  pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;
} catch (error) {
  console.warn('Failed to set PDF.js worker, falling back to default');
}

export interface PdfPlaceholder {
  id: string;
  name: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PlaceholderMapping {
  fileId: string;
  placeholders: PdfPlaceholder[];
}

interface PdfPlaceholderEditorProps {
  pdfUrl: string;
  existingMapping?: PlaceholderMapping | null;
  onSave: (mapping: PlaceholderMapping) => void; // Changed to void for immediate close
  fileId: string;
  templateName?: string;
  onCancel?: () => void;
}

// Interface for selection rectangle
interface SelectionRect {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

// Interface for normalized pointer event (mouse or touch)
interface PointerEvent {
  x: number;
  y: number;
  type: 'mouse' | 'touch';
}

// Memoized component for placeholder overlay to prevent unnecessary re-renders
const PlaceholderOverlay = memo(({ 
  placeholders, 
  selectedPlaceholder, 
  onSelectPlaceholder, 
  displayRect, 
  isSelecting 
}: {
  placeholders: PdfPlaceholder[];
  selectedPlaceholder: PdfPlaceholder | null;
  onSelectPlaceholder: (placeholder: PdfPlaceholder) => void;
  displayRect: { x: number; y: number; width: number; height: number } | null;
  isSelecting: boolean;
}) => {
  return (
    <>
      {/* Enhanced active selection rectangle */}
      {displayRect && isSelecting && displayRect.width > 2 && displayRect.height > 2 && (
        <div 
          className="absolute border-2 border-dashed border-primary bg-primary/20 animate-pulse pdf-selection-rect"
          style={{
            position: 'absolute',
            left: `${displayRect.x}px`,
            top: `${displayRect.y}px`,
            width: `${displayRect.width}px`,
            height: `${displayRect.height}px`,
            pointerEvents: 'none',
            zIndex: 10,
            borderRadius: '2px',
          }}
        />
      )}
      
      {/* Enhanced existing placeholders */}
      {placeholders.map(placeholder => (
        <div
          key={placeholder.id}
          className={`absolute border-2 rounded-sm flex items-center justify-center overflow-hidden pdf-placeholder-field
            ${selectedPlaceholder?.id === placeholder.id 
              ? 'border-primary bg-primary/30 shadow-lg ring-2 ring-primary/50' 
              : 'border-blue-500 bg-blue-500/20 hover:bg-blue-500/30 hover:border-blue-600'
            }`}
          style={{
            position: 'absolute',
            left: `${placeholder.x}px`,
            top: `${placeholder.y}px`,
            width: `${placeholder.width}px`,
            height: `${placeholder.height}px`,
            pointerEvents: 'auto',
          }}
          onClick={(e) => {
            e.stopPropagation();
            onSelectPlaceholder(placeholder);
          }}
          title={`Champ: ${placeholder.name}`}
        >
          <span className="text-xs font-medium truncate px-1 text-center">
            {placeholder.name}
          </span>
        </div>
      ))}
    </>
  );
});

PlaceholderOverlay.displayName = 'PlaceholderOverlay';

const PdfPlaceholderEditor: React.FC<PdfPlaceholderEditorProps> = ({
  pdfUrl,
  existingMapping,
  onSave,
  fileId,
  templateName = "Document",
  onCancel,
}) => {
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pdfDocument, setPdfDocument] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  // Fixed scale at 1.0 (100%) for consistent mapping
  const scale = 1.0;
  
  // Local state - completely isolated from parent
  const [localPlaceholders, setLocalPlaceholders] = useState<PdfPlaceholder[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  
  // Use refs to prevent unnecessary re-renders during placeholder updates
  const placeholdersRef = useRef<PdfPlaceholder[]>([]);
  const lastRenderTimestamp = useRef<number>(0);
  
  const [selectedPlaceholder, setSelectedPlaceholder] = useState<PdfPlaceholder | null>(null);
  const [isAddingPlaceholder, setIsAddingPlaceholder] = useState(false);
  const [isEditingPlaceholder, setIsEditingPlaceholder] = useState(false);
  // Removed isSaving state - no longer needed for immediate close
  const [pdfDimensions, setPdfDimensions] = useState({ width: 0, height: 0 });
  
  // Track PDF rendering state
  const [isPdfRendered, setIsPdfRendered] = useState(false);
  
  // Removed canvas freeze system - using React 18 features instead
  
  // Selection state for marquee tool
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectionRect, setSelectionRect] = useState<SelectionRect | null>(null);
  const [tempSelectionRect, setTempSelectionRect] = useState<SelectionRect | null>(null);
  
  // Minimum size for a valid selection (in pixels)
  const MIN_SELECTION_SIZE = 8;
  
  // Touch and interaction state
  const [isPointerDown, setIsPointerDown] = useState(false);
  const [dragStartTime, setDragStartTime] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const placeholdersLayerRef = useRef<HTMLDivElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  
  // Refs to track render tasks and prevent memory leaks
  const renderTaskRef = useRef<any>(null);
  const pageObjectRef = useRef<any>(null);

  // Add mount tracking for debugging
  useEffect(() => {
    console.log('✅ PdfPlaceholderEditor mounted for fileId:', fileId);
    return () => {
      console.log('❌ PdfPlaceholderEditor unmounting for fileId:', fileId);
    };
  }, [fileId]);
  
  // Prevent any prop changes from causing re-renders
  const stableFileId = useRef(fileId);
  const stablePdfUrl = useRef(pdfUrl);
  
  useEffect(() => {
    if (stableFileId.current !== fileId) {
      console.log('🔄 FileId changed, this should not happen:', stableFileId.current, '->', fileId);
    }
    if (stablePdfUrl.current !== pdfUrl) {
      console.log('🔄 PdfUrl changed, this should not happen:', stablePdfUrl.current !== pdfUrl);
    }
  }, [fileId, pdfUrl]);

  // Get normalized coordinates with improved browser compatibility
  const getNormalizedCoordinates = useCallback((e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>): PointerEvent => {
    if (!canvasRef.current) return { x: 0, y: 0, type: 'mouse' };
    
    const rect = canvasRef.current.getBoundingClientRect();
    
    // Determine event type and get coordinates
    let clientX: number, clientY: number, eventType: 'mouse' | 'touch';
    
    if ('touches' in e && e.touches.length > 0) {
      // Touch event
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
      eventType = 'touch';
    } else if ('changedTouches' in e && e.changedTouches.length > 0) {
      // Touch end event
      clientX = e.changedTouches[0].clientX;
      clientY = e.changedTouches[0].clientY;
      eventType = 'touch';
    } else {
      // Mouse event
      const mouseEvent = e as React.MouseEvent<HTMLDivElement>;
      clientX = mouseEvent.clientX;
      clientY = mouseEvent.clientY;
      eventType = 'mouse';
    }
    
    // Get scroll position with cross-browser compatibility
    let scrollTop = 0, scrollLeft = 0;
    
    // Try different methods to get scroll position
    const scrollContainer = containerRef.current?.closest('[data-radix-scroll-area-viewport]') ||
                           scrollAreaRef.current?.querySelector('[data-radix-scroll-area-viewport]') ||
                           containerRef.current?.parentElement;
    
    if (scrollContainer) {
      scrollTop = scrollContainer.scrollTop || 0;
      scrollLeft = scrollContainer.scrollLeft || 0;
    }
    
    // Calculate coordinates with improved precision for high DPI displays
    const canvasX = clientX - rect.left + scrollLeft;
    const canvasY = clientY - rect.top + scrollTop;
    
    // CRITICAL FIX: Match PdfFieldEditor coordinate conversion exactly
    // The canvas is displayed at 1.4x scale, but we need PDF coordinates at 1x scale
    
    // Convert from canvas display coordinates (1.4x scale) to PDF page coordinates (1x scale)
    // The canvas shows the PDF at 1.4x scale, so we need to scale down to get PDF coordinates
    const baseScale = 1.4; // Must match the baseScale used in renderPage
    const pdfX = canvasX / baseScale;
    const pdfY = canvasY / baseScale;
    
    console.log(`COORDINATE CONVERSION: Canvas (${canvasX}, ${canvasY}) -> PDF (${pdfX}, ${pdfY})`);
    console.log(`PDF dimensions: ${pdfDimensions.width}x${pdfDimensions.height}, Scale: ${baseScale}`);
    
    // Clamp to PDF bounds and round for pixel precision
    const x = Math.round(Math.max(0, Math.min(pdfX, pdfDimensions.width / baseScale)));
    const y = Math.round(Math.max(0, Math.min(pdfY, pdfDimensions.height / baseScale)));
    
    return { x, y, type: eventType };
  }, [pdfDimensions]);

  // Improved render function with better cleanup
  const renderPage = useCallback(async () => {
    if (!pdfDocument || !canvasRef.current) return;

    try {
      // Cancel any previous render task
      if (renderTaskRef.current?.promise) {
        try {
          await renderTaskRef.current.cancel();
        } catch (e) {
          // Cancellation is expected
        }
      }
      
      // Clean up previous page object
      if (pageObjectRef.current && typeof pageObjectRef.current.cleanup === 'function') {
        try {
          pageObjectRef.current.cleanup();
        } catch (e) {
          // Cleanup might fail, continue
        }
      }
      
      // Get the page
      pageObjectRef.current = await pdfDocument.getPage(currentPage);
      
      // Handle high DPI displays for better rendering and accurate coordinates
      // CRITICAL: Use same scale as PdfFieldEditor for coordinate consistency
      const pixelRatio = window.devicePixelRatio || 1;
      const baseScale = 1.4; // Match PdfFieldEditor scale for coordinate compatibility
      const renderScale = baseScale * pixelRatio;

      // Get viewport at render scale for sharp rendering
      const viewport = pageObjectRef.current.getViewport({ scale: renderScale });
      
      const canvas = canvasRef.current;
      const context = canvas.getContext('2d', { 
        alpha: false,
        willReadFrequently: false 
      });
      
      if (!context) {
        throw new Error('Unable to get canvas context');
      }
      
      // Set canvas internal dimensions for high resolution
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      
      // Set display size in CSS pixels to match coordinate system
      const displayWidth = Math.floor(viewport.width / pixelRatio);
      const displayHeight = Math.floor(viewport.height / pixelRatio);
      
      canvas.style.width = `${displayWidth}px`;
      canvas.style.height = `${displayHeight}px`;
      
      // Clear any previous content
      context.clearRect(0, 0, canvas.width, canvas.height);
      
      // Save PDF dimensions in CSS pixels for accurate coordinate mapping
      setPdfDimensions({
        width: displayWidth,
        height: displayHeight
      });
      
      // Create a new render task
      renderTaskRef.current = pageObjectRef.current.render({
        canvasContext: context,
        viewport,
      });
      
      // Wait for rendering to complete
      await renderTaskRef.current.promise;

      // Update placeholder layer dimensions to match display size
      if (placeholdersLayerRef.current) {
        placeholdersLayerRef.current.style.width = `${displayWidth}px`;
        placeholdersLayerRef.current.style.height = `${displayHeight}px`;
      }
      
      // Mark PDF as rendered without causing a state update flicker
      if (!isPdfRendered) {
        setIsPdfRendered(true);
      }
      console.log('PDF page rendered successfully');
    } catch (err: any) {
      if (err.name !== 'RenderingCancelledException') {
        console.error('Error rendering PDF page:', err);
        setError(err.message || 'Error rendering PDF page. Please try again.');
        setIsPdfRendered(false);
      }
    }
  }, [pdfDocument, currentPage]);

  // Effect for rendering pages - completely isolated from placeholder state
  useEffect(() => {
    let isMounted = true;
    
    const renderWithStableState = async () => {
      if (!isMounted) return;
      
      // Removed freeze check - using simpler React optimizations
      
      // Add timestamp check to prevent unnecessary re-renders
      const renderTimestamp = Date.now();
      if (renderTimestamp - lastRenderTimestamp.current < 100) {
        console.log('🔥 Skipping render - too soon after last render');
        return;
      }
      
      // Only set loading state if we're actually going to render
      if (pdfDocument && currentPage) {
        console.log('🎨 Starting PDF render for page:', currentPage);
        setIsPdfRendered(false);
        await renderPage();
        if (isMounted) {
          setIsPdfRendered(true);
          lastRenderTimestamp.current = renderTimestamp;
          console.log('✅ PDF render completed for page:', currentPage);
        }
      }
    };
    
    renderWithStableState();
    
    // Cleanup function - only clean up render task, not the worker
    return () => {
      isMounted = false;
      if (renderTaskRef.current?.promise) {
        try {
          renderTaskRef.current.cancel();
        } catch (e) {
          // Expected during cleanup
        }
      }
    };
  }, [pdfDocument, currentPage]); // Removed freeze dependency - no longer needed

  // Improved PDF loading with better cleanup
  useEffect(() => {
    let loadingTask: any = null;
    let loadedPdf: pdfjsLib.PDFDocumentProxy | null = null;
    let isComponentMounted = true;
    
    const loadPdf = async () => {
      try {
        setIsLoading(true);
        setError(null);

        if (!pdfUrl) return;
        
        console.log('Loading PDF from URL:', pdfUrl);
        
        loadingTask = pdfjsLib.getDocument({
          url: pdfUrl,
          cMapUrl: '//cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/',
          cMapPacked: true,
        });
        
        const pdf = await loadingTask.promise;
        console.log('PDF loaded successfully, pages:', pdf.numPages);
        
        // Only update state if component is still mounted
        if (isComponentMounted) {
          loadedPdf = pdf;
          setPdfDocument(pdf);
          setTotalPages(pdf.numPages);
        } else {
          // Component was unmounted during loading, clean up immediately
          try {
            pdf.destroy();
          } catch (e) {
            console.log('Failed to destroy PDF during unmount');
          }
        }
      } catch (err) {
        console.error('Failed to load PDF:', err);
        if (isComponentMounted) {
          setError(`Failed to load PDF document: ${err instanceof Error ? err.message : 'Unknown error'}. Please check your connection and try again.`);
        }
      } finally {
        if (isComponentMounted) {
          setIsLoading(false);
        }
      }
    };

    if (pdfUrl) {
      loadPdf();
    }

    // Cleanup only on component unmount
    return () => {
      isComponentMounted = false;
      
      // Cancel loading task if still in progress
      if (loadingTask && !loadedPdf) {
        try {
          loadingTask.destroy();
        } catch (e) {
          console.log('Failed to destroy loading task');
        }
      }
      
      // Clean up loaded PDF document only on unmount
      if (loadedPdf) {
        try {
          loadedPdf.destroy();
        } catch (e) {
          console.log('Failed to destroy PDF document');
        }
      }
      
      // Clean up render task
      if (renderTaskRef.current?.promise) {
        try {
          renderTaskRef.current.cancel();
        } catch (e) {
          // Expected during cleanup
        }
      }
      
      // Clean up page object
      if (pageObjectRef.current && typeof pageObjectRef.current.cleanup === 'function') {
        try {
          pageObjectRef.current.cleanup();
        } catch (e) {
          // Expected during cleanup
        }
      }
    };
  }, [pdfUrl]);

  // Separate effect to handle existingMapping changes
  useEffect(() => {
    if (existingMapping) {
      console.log('Existing mapping changed, updating placeholders:', existingMapping.placeholders.length);
      setLocalPlaceholders(existingMapping.placeholders);
    } else {
      console.log('No existing mapping, resetting placeholders');
      setLocalPlaceholders([]);
    }
  }, [existingMapping]);

  // Unified pointer down handler (mouse and touch)
  const handlePointerDown = useCallback((e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
    if (!isAddingPlaceholder || !isPdfRendered) {
      console.log('Pointer down blocked:', { isAddingPlaceholder, isPdfRendered });
      return;
    }
    
    e.preventDefault();
    
    const coords = getNormalizedCoordinates(e);
    console.log('Pointer down at coordinates:', coords);
    
    setDragStartTime(Date.now());
    setIsPointerDown(true);
    setIsSelecting(true);
    
    setSelectionRect({
      startX: coords.x,
      startY: coords.y,
      endX: coords.x,
      endY: coords.y
    });
    setTempSelectionRect(null);
  }, [isAddingPlaceholder, isPdfRendered, getNormalizedCoordinates]);

  // Unified pointer move handler
  const handlePointerMove = useCallback((e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
    if (!isSelecting || !selectionRect || !isPointerDown) return;
    
    e.preventDefault();
    
    const coords = getNormalizedCoordinates(e);
    
    setTempSelectionRect({
      startX: selectionRect.startX,
      startY: selectionRect.startY,
      endX: coords.x,
      endY: coords.y
    });
  }, [isSelecting, selectionRect, isPointerDown, getNormalizedCoordinates]);

  // Reset all selection state cleanly to prevent blinking
  const resetSelectionState = useCallback(() => {
    // Immediately reset selection-related state to avoid visual glitches
    setIsSelecting(false);
    setIsPointerDown(false);
    setSelectionRect(null);
    setTempSelectionRect(null);
  }, []);

  // Unified pointer up handler
  const handlePointerUp = useCallback((e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
    if (!isSelecting || !selectionRect || !tempSelectionRect) {
      resetSelectionState();
      return;
    }
    
    e.preventDefault();
    
    // Check if this was a meaningful drag (not just a click)
    const dragDuration = Date.now() - dragStartTime;
    const minDragTime = 100; // Minimum drag time in ms
    
    // Calculate the final selection rectangle
    const minX = Math.min(tempSelectionRect.startX, tempSelectionRect.endX);
    const maxX = Math.max(tempSelectionRect.startX, tempSelectionRect.endX);
    const minY = Math.min(tempSelectionRect.startY, tempSelectionRect.endY);
    const maxY = Math.max(tempSelectionRect.startY, tempSelectionRect.endY);
    
    const width = maxX - minX;
    const height = maxY - minY;
    
    console.log('Selection completed:', { width, height, dragDuration, minDragTime });
    
    // Only create a placeholder if the selection is large enough and meaningful
    if (width > MIN_SELECTION_SIZE && height > MIN_SELECTION_SIZE && dragDuration > minDragTime) {
      // Generate a unique ID with timestamp
      const newId = `placeholder_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      const newPlaceholder = {
        id: newId,
        name: '',
        page: currentPage,
        x: minX,
        y: minY,
        width,
        height
      };
      
      console.log('Creating placeholder from selection:', newPlaceholder);
      
      setSelectedPlaceholder(newPlaceholder);
      setIsEditingPlaceholder(true);
    } else {
      console.log('Selection too small or too quick, not creating placeholder');
    }
    
    // Reset all selection state
    resetSelectionState();
  }, [isSelecting, selectionRect, tempSelectionRect, currentPage, dragStartTime, resetSelectionState]);

  // Handle pointer leave to clean up drag state
  const handlePointerLeave = useCallback(() => {
    if (isSelecting) {
      resetSelectionState();
    }
  }, [isSelecting, resetSelectionState]);

  // Save the placeholder mapping - IMMEDIATE CLOSE
  const handleSaveMapping = () => {
    const mapping: PlaceholderMapping = {
      fileId,
      placeholders: localPlaceholders,
    };
    
    console.log('Closing editor immediately and saving mapping in background:', mapping);
    
    // Show immediate feedback before closing
    toast({
      title: 'Traitement en cours',
      description: 'Sauvegarde des champs en arrière-plan...',
    });
    
    // Close editor immediately - no loading states
    onSave(mapping);
  };

  // Add a new placeholder with validation - optimized to prevent blinking
  const addPlaceholder = useCallback(() => {
    if (!selectedPlaceholder || !selectedPlaceholder.name.trim()) {
      toast({
        title: 'Erreur',
        description: 'Veuillez entrer un nom pour le champ',
        variant: 'destructive',
      });
      return;
    }

    // Check for duplicate names
    const trimmedName = selectedPlaceholder.name.trim();
    const isDuplicate = localPlaceholders.some(p => p.name.toLowerCase() === trimmedName.toLowerCase());
    
    if (isDuplicate) {
      toast({
        title: 'Erreur',
        description: 'Un champ avec ce nom existe déjà',
        variant: 'destructive',
      });
      return;
    }
    
    const newPlaceholder = {
      ...selectedPlaceholder,
      name: trimmedName,
    };
    
    console.log('Adding new placeholder:', newPlaceholder);
    
    // Use React 18's automatic batching for smooth updates - no freezing needed
    React.startTransition(() => {
      setLocalPlaceholders(prev => [...prev, newPlaceholder]);
      setSelectedPlaceholder(null);
      setIsEditingPlaceholder(false);
      setIsAddingPlaceholder(false); // Exit adding mode after successful creation
      setHasUnsavedChanges(true);
    });
    
    toast({
      title: 'Champ ajouté',
      description: `Le champ "${trimmedName}" a été créé`,
    });
  }, [selectedPlaceholder, localPlaceholders, toast]);

  // Delete a placeholder with confirmation
  const deletePlaceholder = (id: string) => {
    const placeholder = localPlaceholders.find(p => p.id === id);
    if (placeholder) {
      setLocalPlaceholders(prev => prev.filter(p => p.id !== id));
      setHasUnsavedChanges(true); // Mark as having unsaved changes
      
      if (selectedPlaceholder?.id === id) {
        setSelectedPlaceholder(null);
      }
      
      toast({
        title: 'Champ supprimé',
        description: `Le champ "${placeholder.name}" a été supprimé`,
      });
    }
  };

  // Get placeholders for current page - memoize to prevent unnecessary re-renders
  const currentPagePlaceholders = useMemo(() => 
    localPlaceholders.filter(p => p.page === currentPage),
    [localPlaceholders, currentPage]
  );

  // Memoized callback for selecting placeholders to prevent re-renders
  const handleSelectPlaceholder = useCallback((placeholder: PdfPlaceholder) => {
    setSelectedPlaceholder(placeholder);
  }, []);

  // Removed canvas freezing system - using React optimizations instead

  // Compute actual selection rectangle for display
  const displayRect = tempSelectionRect ? {
    x: Math.min(tempSelectionRect.startX, tempSelectionRect.endX),
    y: Math.min(tempSelectionRect.startY, tempSelectionRect.endY),
    width: Math.abs(tempSelectionRect.endX - tempSelectionRect.startX),
    height: Math.abs(tempSelectionRect.endY - tempSelectionRect.startY)
  } : null;

  // Get total count of placeholders
  const totalPlaceholders = localPlaceholders.length;

  return (
    <div className="flex flex-col h-full">
      {isLoading && (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <span className="ml-2">Chargement du PDF...</span>
        </div>
      )}

      {error && (
        <div className="bg-destructive/10 p-4 rounded-md my-4">
          <div className="flex items-center">
            <AlertCircle className="h-5 w-5 text-destructive mr-2" />
            <p className="text-destructive">{error}</p>
          </div>
        </div>
      )}

      {!isLoading && !error && pdfDocument && (
        <>
          {/* Improved instruction panel */}
          <div className="flex justify-between items-center mb-4 p-3 bg-muted/30 rounded-lg">
            <div className="flex items-center space-x-2">
              <Info className="h-4 w-4 text-blue-500" />
              <p className="text-sm">
                {!isPdfRendered 
                  ? "Chargement du PDF en cours..."
                  : isAddingPlaceholder 
                    ? "Cliquez et glissez sur le PDF pour créer un nouveau champ" 
                    : "Activez le mode création pour ajouter des champs automatiques"
                }
              </p>
            </div>
            <div className="flex items-center space-x-2">
              {!isPdfRendered && (
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              )}
              <Badge variant="secondary" className="text-xs">
                {totalPlaceholders} champ{totalPlaceholders !== 1 ? 's' : ''} défini{totalPlaceholders !== 1 ? 's' : ''}
              </Badge>
            </div>
          </div>

          <div className="flex flex-1 gap-4 h-full">
            <Card className="flex-1">
              <CardContent className="p-4 relative">
                {/* Enhanced navigation controls */}
                <div className="flex justify-center items-center mb-4 space-x-4">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    disabled={currentPage <= 1}
                    className="flex items-center justify-center min-w-[120px]"
                  >
                    <ChevronLeft className="h-4 w-4 mr-1" />
                    Précédente
                  </Button>
                  <div className="flex items-center space-x-2 bg-muted px-3 py-1 rounded-md">
                    <span className="text-sm font-medium">Page</span>
                    <span className="text-sm bg-background px-2 py-0.5 rounded text-center min-w-[2rem]">
                      {currentPage}
                    </span>
                    <span className="text-sm text-muted-foreground">/ {totalPages}</span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                    disabled={currentPage >= totalPages}
                    className="flex items-center justify-center min-w-[120px]"
                  >
                    Suivante
                    <ChevronRight className="h-4 w-4 ml-1" />
                  </Button>
                </div>

                <ScrollArea className="h-[70vh]" ref={scrollAreaRef}>
                  <div 
                    ref={containerRef} 
                    className={`relative select-none pdf-editor-container ${
                      isAddingPlaceholder 
                        ? 'cursor-crosshair pdf-drag-active' 
                        : 'cursor-default'
                    }`}
                    onMouseDown={handlePointerDown}
                    onMouseMove={handlePointerMove}
                    onMouseUp={handlePointerUp}
                    onMouseLeave={handlePointerLeave}
                    onTouchStart={handlePointerDown}
                    onTouchMove={handlePointerMove}
                    onTouchEnd={handlePointerUp}
                    style={{ touchAction: isAddingPlaceholder ? 'none' : 'auto' }}
                  >
                    {/* PDF Canvas */}
                    <canvas 
                      ref={canvasRef} 
                      className="block shadow-sm border border-border/20 rounded pdf-canvas" 
                      key={`pdf-canvas-stable-${currentPage}-${fileId}`}
                      style={{ 
                        imageRendering: 'crisp-edges',
                        WebkitUserSelect: 'none',
                        MozUserSelect: 'none',
                        msUserSelect: 'none',
                        userSelect: 'none',
                        willChange: 'auto'
                      }}
                    />
                    
                    {/* Enhanced help text overlay */}
                    {isAddingPlaceholder && !isSelecting && (
                      <div className="absolute top-4 left-1/2 transform -translate-x-1/2 bg-primary/90 text-white px-4 py-2 rounded-full text-sm shadow-lg backdrop-blur-sm">
                        <MousePointer2 className="h-4 w-4 inline mr-2" />
                        Cliquez et glissez pour sélectionner une zone
                      </div>
                    )}
                    
                    {/* Placeholder overlay layer - optimized to prevent re-renders */}
                    <div 
                      ref={placeholdersLayerRef} 
                      className="absolute top-0 left-0 pointer-events-none pdf-placeholder-overlay"
                      style={{ 
                        position: 'absolute', 
                        top: 0, 
                        left: 0, 
                        zIndex: 2 // Above frozen canvas
                      }}
                    >
                      <PlaceholderOverlay
                        placeholders={currentPagePlaceholders}
                        selectedPlaceholder={selectedPlaceholder}
                        onSelectPlaceholder={handleSelectPlaceholder}
                        displayRect={displayRect}
                        isSelecting={isSelecting}
                      />
                    </div>
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>

            {/* Enhanced sidebar */}
            <div className="w-80">
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <h3 className="text-lg font-medium">Champs Créés ({totalPlaceholders})</h3>
                  <Button
                    size="sm"
                    onClick={() => {
                      setIsAddingPlaceholder(!isAddingPlaceholder);
                      if (isSelecting) {
                        setIsSelecting(false);
                        setIsPointerDown(false);
                        setSelectionRect(null);
                        setTempSelectionRect(null);
                      }
                    }}
                    variant={isAddingPlaceholder ? "secondary" : "default"}
                    className="whitespace-nowrap"
                    disabled={!isPdfRendered}
                  >
                    {isAddingPlaceholder ? (
                      <>
                        <X className="h-4 w-4 mr-1" /> Annuler
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4 mr-1" /> Ajouter
                      </>
                    )}
                  </Button>
                </div>

                <ScrollArea className="h-[calc(70vh-8rem)]">
                  <div className="space-y-2">
                    {totalPlaceholders === 0 ? (
                      <div className="text-center py-8 text-muted-foreground">
                        <MousePointer2 className="h-8 w-8 mx-auto mb-2 opacity-50" />
                        <p className="text-sm">Aucun champ créé</p>
                        <p className="text-xs mt-1">Activez le mode création pour commencer</p>
                      </div>
                    ) : (
                      localPlaceholders.map(placeholder => (
                        <div 
                          key={placeholder.id} 
                          className={`flex flex-col p-3 rounded-md border transition-all duration-200 cursor-pointer ${
                            selectedPlaceholder?.id === placeholder.id 
                              ? 'bg-muted border-primary shadow-sm' 
                              : 'hover:bg-muted/50 border-transparent hover:border-border'
                          }`}
                          onClick={() => {
                            setSelectedPlaceholder(placeholder);
                            setCurrentPage(placeholder.page);
                          }}
                        >
                          <div className="flex items-center justify-between">
                            <Badge variant="outline" className="mr-2 font-mono text-xs">
                              {placeholder.name}
                            </Badge>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 opacity-70 hover:opacity-100"
                              onClick={(e) => {
                                e.stopPropagation();
                                deletePlaceholder(placeholder.id);
                              }}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                          <div className="flex justify-between items-center mt-1 text-xs text-muted-foreground">
                            <span>Page {placeholder.page}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </ScrollArea>

                <div className="flex flex-col gap-2 pt-4 border-t">
                  <Button 
                    className="w-full" 
                    onClick={handleSaveMapping}
                    variant={hasUnsavedChanges ? "default" : "outline"}
                    data-testid="pdf-editor-save-button"
                  >
                    <Save className="h-4 w-4 mr-2" />
                    {hasUnsavedChanges ? 'Enregistrer les modifications' : 'Enregistrer'} {totalPlaceholders > 0 ? `(${totalPlaceholders})` : ''}
                  </Button>
                  
                  {onCancel && (
                    <Button 
                      className="w-full" 
                      variant="outline"
                      onClick={() => {
                        // IMMEDIATE CLOSE on cancel
                        console.log('Closing editor immediately on cancel');
                        onCancel();
                      }}
                    >
                      Annuler
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Enhanced dialog for adding/editing placeholder - NO BLUR to prevent interference */}
      <Dialog open={isEditingPlaceholder} onOpenChange={setIsEditingPlaceholder}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nouveau Champ</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="placeholder-name">Nom du champ</Label>
              <Input
                id="placeholder-name"
                placeholder="ex: nom_patient, date_consultation"
                value={selectedPlaceholder?.name || ''}
                onChange={(e) => {
                  if (selectedPlaceholder) {
                    setSelectedPlaceholder({
                      ...selectedPlaceholder,
                      name: e.target.value,
                    });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && selectedPlaceholder?.name.trim()) {
                    addPlaceholder();
                  }
                }}
                autoFocus
                className="font-mono"
              />
              <div className="text-xs text-muted-foreground mt-2">
                <p>Exemples: nom_patient, date_consultation, diagnostic, tarif</p>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditingPlaceholder(false)}>
              Annuler
            </Button>
            <Button 
              onClick={addPlaceholder}
              disabled={!selectedPlaceholder?.name.trim()}
            >
              <Save className="h-4 w-4 mr-2" />
              Créer le champ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default PdfPlaceholderEditor; 