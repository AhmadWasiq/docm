import React, { useState, useEffect, useRef, useCallback, useMemo, useLayoutEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { BlurredDialog } from '@/components/ui/blurred-dialog';
import { useToast } from '@/hooks/use-toast';
import { 
  Loader2, 
  Plus, 
  Trash2, 
  Save, 
  ChevronLeft, 
  ChevronRight, 
  MousePointer2,
  Eye,
  EyeOff
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';

// Import PDF.js
import * as pdfjsLib from 'pdfjs-dist';

// Set PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

// Types
export interface PdfField {
  id: string;
  name: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FieldMapping {
  fileId: string;
  placeholders: PdfField[];
}

interface PdfFieldEditorProps {
  pdfUrl: string;
  existingMapping?: FieldMapping | null;
  onSave: (mapping: FieldMapping) => void; // Changed to void for immediate close
  fileId: string;
  templateName?: string;
  onCancel?: () => void;
}

// Selection state
interface Selection {
  isActive: boolean;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

// ZERO-RENDER Field overlay - AGGRESSIVE anti-blinking with mouse event isolation
const FieldOverlay = React.memo(({ 
  field, 
  isSelected,
  onSelect,
  onDelete
}: {
  field: PdfField;
  isSelected: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) => (
  <div
    className={`absolute border-2 cursor-pointer ${
      isSelected 
        ? 'border-blue-500 bg-blue-500/20' 
        : 'border-green-500 bg-green-500/10'
    }`}
    style={{
      // CRITICAL FIX: Convert PDF coordinates to display coordinates for overlay positioning
      // field coordinates are in PDF space (scaled down), but display needs canvas coordinates
      left: `${field.x * 1.4}px`,  // Scale up by baseScale for display
      top: `${field.y * 1.4}px`,
      width: `${field.width * 1.4}px`,
      height: `${field.height * 1.4}px`,
      pointerEvents: 'auto',
    }}
    onMouseDown={(e) => {
      // ZERO-RENDER: Prevent ALL event propagation and re-renders
      e.preventDefault();
      e.stopPropagation();
      
      // Only trigger selection on EXPLICIT click, not during mouse movement
      if (e.button === 0) { // Left mouse button only
        requestAnimationFrame(() => {
          onSelect();
        });
      }
    }}
    onMouseMove={(e) => {
      // ZERO-RENDER: Block ALL mouse movement events from reaching parent
      e.preventDefault();
      e.stopPropagation();
    }}
    onMouseEnter={(e) => {
      // ZERO-RENDER: Block mouse enter events
      e.preventDefault();
      e.stopPropagation();
    }}
    onMouseLeave={(e) => {
      // ZERO-RENDER: Block mouse leave events  
      e.preventDefault();
      e.stopPropagation();
    }}
    title={field.name}
  >
    <div className="absolute -top-6 left-0 bg-white px-1 py-0.5 text-xs border rounded shadow-sm">
      {field.name}
      <button
        onMouseDown={(e) => {
          // AGGRESSIVE: Prevent ALL event propagation
          e.preventDefault();
          e.stopPropagation();
          // Use RAF to prevent render blocking
          requestAnimationFrame(() => {
            onDelete();
          });
        }}
        onMouseMove={(e) => {
          // ZERO-RENDER: Block mouse events on delete button
          e.preventDefault();
          e.stopPropagation();
        }}
                          className="ml-1 text-red-600"
      >
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  </div>
), (prevProps, nextProps) => {
  // ULTRA-AGGRESSIVE: Only re-render if field properties actually changed
  return (
    prevProps.field.id === nextProps.field.id &&
    prevProps.field.name === nextProps.field.name &&
    prevProps.field.x === nextProps.field.x &&
    prevProps.field.y === nextProps.field.y &&
    prevProps.field.width === nextProps.field.width &&
    prevProps.field.height === nextProps.field.height &&
    prevProps.isSelected === nextProps.isSelected
    // Skip function comparisons to prevent re-renders from function recreation
  );
});

// Main component - deeply memoized to prevent unnecessary re-renders
const PdfFieldEditor = React.memo(function PdfFieldEditor({
  pdfUrl,
  existingMapping,
  onSave,
  fileId,
  templateName,
  onCancel
}: PdfFieldEditorProps) {
  const { toast } = useToast();
  
  // CRITICAL FIX: Track prop changes to identify parent re-render causes
  const prevProps = useRef<PdfFieldEditorProps | null>(null);
  useEffect(() => {
    if (prevProps.current) {
      const currentProps = { pdfUrl, existingMapping, onSave, fileId, templateName, onCancel };
      const prevPropsValue = prevProps.current;
      
      Object.entries(currentProps).forEach(([key, value]) => {
        if (prevPropsValue[key as keyof PdfFieldEditorProps] !== value) {
          console.log(`🔴 Prop changed: ${key}`, { prev: prevPropsValue[key as keyof PdfFieldEditorProps], current: value });
        }
      });
    }
    prevProps.current = { pdfUrl, existingMapping, onSave, fileId, templateName, onCancel };
  });
  
  // PDF state
  const [pdfDocument, setPdfDocument] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  
  // Use refs for canvas-related data to prevent re-renders
  const canvasSizeRef = useRef({ width: 0, height: 0 });
  
  // CRITICAL FIX: Prevent PDF.js render task interference and Dialog conflicts
  const renderRequestRef = useRef(false);
  const pendingRenderRef = useRef<Promise<void> | null>(null);
  const currentRenderTaskRef = useRef<any>(null);
  const canvasElementRef = useRef<HTMLCanvasElement | null>(null);
  
  // Fields state
  const [fields, setFields] = useState<PdfField[]>([]);
  const [showFields, setShowFields] = useState(true);
  
  // ZERO-RENDER: Use ref for selected field to prevent re-renders during field interaction
  const selectedFieldIdRef = useRef<string | null>(null);
  const [selectedFieldIdDisplay, setSelectedFieldIdDisplay] = useState<string | null>(null);
  
  // AGGRESSIVE MOUSE ISOLATION - NO RE-RENDERS FROM MOUSE MOVEMENT
  const [isCreatingField, setIsCreatingField] = useState(false);
  
  // Use ref to avoid stale closure issues in event handlers
  const isCreatingFieldRef = useRef(false);
  
  // CRITICAL FIX: Use ref for selection to NEVER trigger re-renders during mouse movement
  const selectionRef = useRef<Selection>({
    isActive: false,
    startX: 0,
    startY: 0,
    currentX: 0,
    currentY: 0
  });
  
  // ZERO-RENDER: Use direct DOM manipulation instead of React state for selection display
  const selectionDisplayRef = useRef<HTMLDivElement | null>(null);
  
  // CRITICAL FIX: Throttle selection display updates to prevent excessive re-renders
  const lastSelectionUpdateRef = useRef(0);
  const selectionUpdateThrottleMs = 16; // ~60fps throttling
  

  
  // CRITICAL FIX: Use useLayoutEffect for DOM/visibility updates to prevent mid-paint flicker
  useLayoutEffect(() => {
    // Clean up any lingering mouse event handlers when creation mode changes
    if (!isCreatingField) {
      // Reset selection state immediately to prevent stale handlers
      selectionRef.current = {
        isActive: false,
        startX: 0,
        startY: 0,
        currentX: 0,
        currentY: 0
      };
      
      // ZERO-RENDER: Hide selection display with direct DOM manipulation
      if (selectionDisplayRef.current) {
        selectionDisplayRef.current.style.display = 'none';
      }
    }
  }, [isCreatingField]); // Only depend on isCreatingField to avoid re-render loops
  
  // CRITICAL FIX: Use ref to access current fields without triggering re-renders
  const fieldsRef = useRef<PdfField[]>([]);
  
  // Keep refs in sync with state
  useEffect(() => {
    fieldsRef.current = fields;
  }, [fields]);
  
  useEffect(() => {
    isCreatingFieldRef.current = isCreatingField;
  }, [isCreatingField]);
  
  // Keep selected field ref in sync with display state
  useEffect(() => {
    if (selectedFieldIdDisplay !== selectedFieldIdRef.current) {
      selectedFieldIdRef.current = selectedFieldIdDisplay;
    }
  }, [selectedFieldIdDisplay]);
  
  // Dialog state
  const [newFieldDialog, setNewFieldDialog] = useState<{
    isOpen: boolean;
    name: string;
    bounds: { x: number; y: number; width: number; height: number } | null;
  }>({
    isOpen: false,
    name: '',
    bounds: null
  });
  
    // Local editing state - no more isSaving since we close immediately  
  const [hasChanges, setHasChanges] = useState(false);



  // Refs
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const renderTaskRef = useRef<any>(null);

  // Initialize fields from existing mapping
  useEffect(() => {
    if (existingMapping?.placeholders) {
      setFields(existingMapping.placeholders);
    }
  }, [existingMapping]);

  // Load PDF document
  useEffect(() => {
    let isMounted = true;
    
    const loadPdf = async () => {
      try {
        setIsLoading(true);
        const loadingTask = pdfjsLib.getDocument(pdfUrl);
        const pdf = await loadingTask.promise;
        
        if (isMounted) {
          setPdfDocument(pdf);
          setTotalPages(pdf.numPages);
          setCurrentPage(1);
        }
      } catch (error) {
        console.error('Error loading PDF:', error);
        if (isMounted) {
          toast({
            title: 'Erreur',
            description: 'Impossible de charger le PDF',
            variant: 'destructive'
          });
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadPdf();
    
    return () => {
      isMounted = false;
      // Cancel any active render tasks
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }
      if (currentRenderTaskRef.current) {
        currentRenderTaskRef.current.cancel();
        currentRenderTaskRef.current = null;
      }
      // Reset render flags
      renderRequestRef.current = false;
      pendingRenderRef.current = null;
    };
  }, [pdfUrl, toast]);

  // Canvas rendering optimized with research-based techniques

  // Render current page with RENDER TASK DEDUPLICATION - PREVENTS PDF.js INTERFERENCE
  const renderPage = useCallback(async () => {
    if (!pdfDocument || !canvasRef.current || !currentPage) return;

    // CRITICAL FIX: Prevent multiple simultaneous render calls (PDF.js interference)
    if (renderRequestRef.current) {
      // Already rendering, return existing promise to prevent interference
      return pendingRenderRef.current;
    }

    renderRequestRef.current = true;
    
    const renderPromise = (async () => {
      try {
        // Optimized rendering pipeline
        
        // Cancel previous render
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
          renderTaskRef.current = null;
        }

        const page = await pdfDocument.getPage(currentPage);
        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');
        
        if (!context) return;

        // CRITICAL: Coordinate system scale - MUST match fillPdfWithCoordinates function
        const baseScale = 1.4; // Good readable size, coordinate captured at this scale
        const scale = baseScale;

        // High DPI support
        const pixelRatio = window.devicePixelRatio || 1;
        const renderScale = scale * pixelRatio;
        
        // Get viewport at render scale for sharp rendering (like old editor)
        const viewport = page.getViewport({ scale: renderScale });
        
        // Set canvas internal dimensions for high resolution
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        
        // Set display size in CSS pixels to match coordinate system
        const displayWidth = Math.floor(viewport.width / pixelRatio);
        const displayHeight = Math.floor(viewport.height / pixelRatio);
        
        canvas.style.width = `${displayWidth}px`;
        canvas.style.height = `${displayHeight}px`;

        // Store canvas size in ref (not state) to avoid re-renders
        canvasSizeRef.current = {
          width: displayWidth,
          height: displayHeight
        };

        // Clear any previous content
        context.clearRect(0, 0, canvas.width, canvas.height);
        
        // CRITICAL FIX: Enhanced render task management to prevent Dialog interference
        const renderTask = page.render({
          canvasContext: context,
          viewport: viewport
        });
        
        // Store the current render task for potential cancellation
        currentRenderTaskRef.current = renderTask;

        await renderTask.promise;
        
        // Clear the render task reference only if this is still the current task
        if (currentRenderTaskRef.current === renderTask) {
          currentRenderTaskRef.current = null;
        }
        
        // Canvas render complete with optimized pipeline
      } catch (error: any) {
        if (error.name !== 'RenderingCancelledException') {
          console.error('Error rendering page:', error);
        }
      } finally {
        // CRITICAL: Reset render flags to allow next render
        renderRequestRef.current = false;
        pendingRenderRef.current = null;
      }
    })();
    
    // Store pending promise for deduplication
    pendingRenderRef.current = renderPromise;
    
    return renderPromise;
  }, [pdfDocument, currentPage]);

  // Render page when PDF or page changes - but NOT when fields change
  useEffect(() => {
    renderPage();
  }, [pdfDocument, currentPage]); // Removed renderPage dependency to prevent field-triggered re-renders

  // Canvas state optimized with research-based throttling approach

  // Re-render on window resize for responsive scaling - FIXED: removed renderPage dependency
  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    
    const handleResize = () => {
      // Clear previous timeout
      if (timeoutId) clearTimeout(timeoutId);
      
      // Debounce resize events - use ref to avoid dependency
      timeoutId = setTimeout(() => {
        if (pdfDocument && canvasRef.current && currentPage) {
          // Direct call without dependency to prevent re-renders during field updates
          renderPage();
        }
      }, 150);
    };

    window.addEventListener('resize', handleResize);
    
    return () => {
      window.removeEventListener('resize', handleResize);
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, []); // Empty dependency array - stable resize handler

  // Get coordinates from mouse event
  // CRITICAL: Convert canvas display coordinates to PDF page coordinates
  const getCoordinates = useCallback((e: React.MouseEvent) => {
    if (!canvasRef.current || !canvasSizeRef.current) return { x: 0, y: 0 };

    // Get mouse position relative to canvas display
    const rect = canvasRef.current.getBoundingClientRect();
    const canvasX = e.clientX - rect.left;
    const canvasY = e.clientY - rect.top;

    // The canvas is displayed at 1.4x scale, but we need PDF coordinates at 1x scale
    // Canvas display size is stored in canvasSizeRef.current (which is at 1.4x scale)
    const canvasDisplayWidth = canvasSizeRef.current.width;
    const canvasDisplayHeight = canvasSizeRef.current.height;

    // Convert from canvas display coordinates (1.4x scale) to PDF page coordinates (1x scale)
    // The canvas shows the PDF at 1.4x scale, so we need to scale down to get PDF coordinates
    const baseScale = 1.4;
    const pdfX = canvasX / baseScale;
    const pdfY = canvasY / baseScale;

    console.log(`COORDINATE CONVERSION: Canvas (${canvasX}, ${canvasY}) -> PDF (${pdfX}, ${pdfY})`);
    console.log(`Canvas display: ${canvasDisplayWidth}x${canvasDisplayHeight}, Scale: ${baseScale}`);

    return {
      x: Math.round(pdfX),
      y: Math.round(pdfY)
    };
  }, []);

  // ZERO-RENDER mouse down - NO STATE UPDATES, REFS ONLY
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (!isCreatingFieldRef.current) return;
    
    // AGGRESSIVE: Prevent ANY event propagation that could trigger renders
    e.preventDefault();
    e.stopPropagation();
    
    const coords = getCoordinates(e);
    // CRITICAL: Use ref - NO re-render
    selectionRef.current = {
      isActive: true,
      startX: coords.x,
      startY: coords.y,
      currentX: coords.x,
      currentY: coords.y
    };
  }, [getCoordinates]); // Removed isCreatingField dependency to prevent callback recreation

  // ZERO-RENDER mouse move - Direct DOM manipulation, NO React state updates
  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    // AGGRESSIVE: Check ref directly - NO state dependency
    if (!isCreatingFieldRef.current || !selectionRef.current.isActive) {
      return;
    }
    
    // AGGRESSIVE: Prevent ALL event propagation
    e.preventDefault();
    e.stopPropagation();
    
    // CRITICAL: Update ref directly - ZERO re-renders
    const coords = getCoordinates(e);
    selectionRef.current.currentX = coords.x;
    selectionRef.current.currentY = coords.y;
    
    // ZERO-RENDER: Direct DOM manipulation for visual feedback - NO REACT STATE
    const now = Date.now();
    if (now - lastSelectionUpdateRef.current >= selectionUpdateThrottleMs) {
      lastSelectionUpdateRef.current = now;
      
      requestAnimationFrame(() => {
        if (!selectionRef.current.isActive || !selectionDisplayRef.current) return;
        
        const selection = selectionRef.current;
        
        // CRITICAL FIX: Convert PDF coordinates back to display coordinates for visual overlay
        // selectionRef stores scaled-down PDF coordinates, but display needs canvas coordinates
        const baseScale = 1.4; // Must match the scale used in getCoordinates
        
        const pdfX = Math.min(selection.startX, selection.currentX);
        const pdfY = Math.min(selection.startY, selection.currentY);
        const pdfWidth = Math.abs(selection.currentX - selection.startX);
        const pdfHeight = Math.abs(selection.currentY - selection.startY);
        
        // Scale back up to display coordinates
        const displayX = pdfX * baseScale;
        const displayY = pdfY * baseScale;
        const displayWidth = pdfWidth * baseScale;
        const displayHeight = pdfHeight * baseScale;
        
        // Direct DOM updates - NO React re-renders
        if (displayWidth > 5 && displayHeight > 5) {
          const selectionDiv = selectionDisplayRef.current;
          selectionDiv.style.display = 'block';
          selectionDiv.style.left = `${displayX}px`;
          selectionDiv.style.top = `${displayY}px`;
          selectionDiv.style.width = `${displayWidth}px`;
          selectionDiv.style.height = `${displayHeight}px`;
        } else {
          selectionDisplayRef.current.style.display = 'none';
        }
      });
    }
  }, [getCoordinates]); // Removed isCreatingField dependency to prevent callback recreation

  // ZERO-RENDER mouse up - ONLY STATE UPDATE WHEN SELECTION COMPLETE
  const handleMouseUp = useCallback((e: React.MouseEvent) => {
    // AGGRESSIVE: Check ref directly
    if (!selectionRef.current.isActive || !isCreatingFieldRef.current) return;
    
    // AGGRESSIVE: Prevent ALL event propagation
    e.preventDefault();
    e.stopPropagation();
    
    // Calculate selection bounds from ref
    const selection = selectionRef.current;
    const x = Math.min(selection.startX, selection.currentX);
    const y = Math.min(selection.startY, selection.currentY);
    const width = Math.abs(selection.currentX - selection.startX);
    const height = Math.abs(selection.currentY - selection.startY);
    
    // Reset ref immediately
    selectionRef.current = {
      isActive: false,
      startX: 0,
      startY: 0,
      currentX: 0,
      currentY: 0
    };
    
    // ZERO-RENDER: Hide selection display with direct DOM manipulation
    if (selectionDisplayRef.current) {
      selectionDisplayRef.current.style.display = 'none';
    }
    
    // Only create field if selection is large enough
    if (width > 20 && height > 10) {
      // SINGLE state update - batched with startTransition
      React.startTransition(() => {
        setNewFieldDialog({
          isOpen: true,
          name: '',
          bounds: { x, y, width, height }
        });
        setIsCreatingField(false);
      });
    } else {
      // Just reset creation state
      React.startTransition(() => {
        setIsCreatingField(false);
      });
    }
  }, []); // Removed isCreatingField dependency to prevent callback recreation

  // Create new field - WITH CANVAS FREEZE PROTECTION
  const createField = useCallback(() => {
    if (!newFieldDialog.bounds || !newFieldDialog.name.trim()) return;
    
    const fieldName = newFieldDialog.name.trim();
    
    // Check for duplicate names
    if (fields.some(f => f.name.toLowerCase() === fieldName.toLowerCase())) {
      toast({
        title: 'Erreur',
        description: 'Un champ avec ce nom existe déjà',
        variant: 'destructive'
      });
      return;
    }
    
    const newField: PdfField = {
      id: `field_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      name: fieldName,
      page: currentPage,
      ...newFieldDialog.bounds
    };
    
    // Canvas optimized with research-based throttling
    
    // Use React 18's startTransition to prevent blinking during field creation
    React.startTransition(() => {
      setFields(prev => [...prev, newField]);
      setHasChanges(true);
      setNewFieldDialog({ isOpen: false, name: '', bounds: null });
      setIsCreatingField(false); // Ensure creation mode is disabled
    });
    
    toast({
      title: 'Succès',
      description: `Champ "${fieldName}" créé`
    });
  }, [newFieldDialog, currentPage, toast]); // CRITICAL FIX: Removed 'fields' dependency to prevent cascade re-renders

  // Delete field - WITH CANVAS FREEZE PROTECTION
  const deleteField = useCallback((fieldId: string) => {
    // Canvas optimized with research-based throttling
    
    // Clear ref immediately - NO re-render
    if (selectedFieldIdRef.current === fieldId) {
      selectedFieldIdRef.current = null;
    }
    
    // Use React 18's startTransition to prevent blinking during field deletion
    React.startTransition(() => {
      setFields(prev => prev.filter(f => f.id !== fieldId));
      setSelectedFieldIdDisplay(null);
      setHasChanges(true);
    });
  }, []);

  // IMMEDIATE CLOSE: Save mapping data and close editor immediately
  const handleSave = useCallback(() => {
    // CRITICAL FIX: Use ref to access current fields without dependency
    const currentFields = fieldsRef.current;
    
    const mapping: FieldMapping = {
      fileId,
      placeholders: currentFields
    };
    
    console.log('Closing PdfFieldEditor immediately and saving mapping in background:', mapping);
    
    // Show immediate feedback before closing
    toast({
      title: 'Traitement en cours',
      description: 'Sauvegarde des champs en arrière-plan...',
    });
    
    // Close editor immediately - no loading states
    onSave(mapping);
  }, [fileId, onSave, toast]);

  // Get fields for current page
  const currentPageFields = useMemo(() => 
    fields.filter(f => f.page === currentPage),
    [fields, currentPage]
  );

  // Throttle field selection display updates
  const lastFieldSelectionUpdateRef = useRef(0);
  const fieldSelectionThrottleMs = 100; // Throttle to prevent rapid re-renders

  // ZERO-RENDER field selection - only update ref, no immediate re-render
  const handleFieldSelect = useCallback((fieldId: string) => {
    // CRITICAL: Block ALL field selection during field creation to prevent ANY re-renders
    if (isCreatingFieldRef.current) {
      console.log('🚫 Field selection blocked during creation mode');
      return;
    }
    
    // Update ref immediately - NO re-render
    selectedFieldIdRef.current = fieldId;
    
    // Throttle display updates to prevent excessive re-renders during rapid field interactions
    const now = Date.now();
    if (now - lastFieldSelectionUpdateRef.current >= fieldSelectionThrottleMs) {
      lastFieldSelectionUpdateRef.current = now;
      
      requestAnimationFrame(() => {
        // Triple-check: still not creating and ref is still the same
        if (!isCreatingFieldRef.current && selectedFieldIdRef.current === fieldId) {
          React.startTransition(() => {
            setSelectedFieldIdDisplay(fieldId);
          });
        }
      });
    }
  }, []);

  // AGGRESSIVE: NO real-time selection display to prevent ANY re-renders during mouse movement

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-96 space-y-4">
        <Loader2 className="h-12 w-12 animate-spin text-blue-500" />
        <div className="text-center">
          <h3 className="text-lg font-semibold">Chargement du PDF...</h3>
          <p className="text-sm text-muted-foreground">Veuillez patienter</p>
        </div>
      </div>
    );
  }

  return (
    <div 
      className="flex flex-col h-full space-y-4"
      onMouseMove={(e) => {
        // CRITICAL FIX: Stop ALL mouse events from reaching parent Dialog
        e.stopPropagation();
      }}
      onMouseEnter={(e) => {
        e.stopPropagation();
      }}
      onMouseLeave={(e) => {
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
      }}
    >
             {/* Header - Improved layout */}
       <div className="flex items-center justify-between mb-4 p-4 bg-gray-50 rounded-lg">
         <div className="flex items-center space-x-4">
           <p className="text-sm font-medium text-gray-700">
             {fields.length} champ(s) défini(s)
           </p>
           <Button
             variant="outline"
             size="sm"
             onClick={() => setShowFields(!showFields)}
           >
             {showFields ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
             {showFields ? 'Masquer' : 'Afficher'}
           </Button>
         </div>
        <div className="flex items-center space-x-2">
          {!isCreatingField ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsCreatingField(true)}
            >
              <Plus className="h-4 w-4 mr-2" />
              Nouveau champ
            </Button>
          ) : (
            <div className="flex items-center space-x-2">
              <Button
                variant="default"
                size="sm"
                className="bg-blue-600"
                disabled
              >
                <Plus className="h-4 w-4 mr-2" />
                Mode création actif
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsCreatingField(false)}
              >
                Annuler
              </Button>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-1 gap-3">
        {/* PDF Viewer - Optimized width */}
        <div className="flex-1 max-w-[calc(100%-300px)]">
          <Card
            onMouseMove={(e) => {
              // CRITICAL FIX: Stop mouse events from Card component
              e.stopPropagation();
            }}
            onMouseEnter={(e) => {
              e.stopPropagation();
            }}
            onMouseLeave={(e) => {
              e.stopPropagation();
            }}
          >
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm">
                  Aperçu PDF - Page {currentPage} / {totalPages}
                </CardTitle>
                <div className="flex items-center space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    disabled={currentPage <= 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                    disabled={currentPage >= totalPages}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent
              onMouseMove={(e) => {
                // CRITICAL FIX: Stop mouse events from CardContent
                e.stopPropagation();
              }}
              onMouseEnter={(e) => {
                e.stopPropagation();
              }}
              onMouseLeave={(e) => {
                e.stopPropagation();
              }}
            >
              <ScrollArea
                className="h-[calc(95vh-8rem)]"
                onMouseMove={(e) => {
                  // CRITICAL FIX: Stop mouse events from ScrollArea
                  e.stopPropagation();
                }}
                onMouseEnter={(e) => {
                  e.stopPropagation();
                }}
                onMouseLeave={(e) => {
                  e.stopPropagation();
                }}
              >
                <div 
                  ref={containerRef}
                  className="relative"
                  onMouseMove={(e) => {
                    // CRITICAL FIX: Stop all mouse events from reaching Dialog
                    e.stopPropagation();
                  }}
                  onMouseEnter={(e) => {
                    e.stopPropagation();
                  }}
                  onMouseLeave={(e) => {
                    e.stopPropagation();
                  }}
                >
                  {/* LAYER 1: Static PDF Canvas - ISOLATED from Dialog events */}
                  <canvas
                    ref={(el) => {
                      canvasRef.current = el;
                      canvasElementRef.current = el;
                    }}
                    className="block shadow-sm border border-border/20 rounded"
                    style={{ 
                      imageRendering: 'crisp-edges',
                      display: 'block'
                    }}
                    onMouseMove={(e) => {
                      // CRITICAL FIX: Stop event propagation to prevent Dialog re-renders
                      e.stopPropagation();
                    }}
                    onMouseEnter={(e) => {
                      // CRITICAL FIX: Stop event propagation to prevent Dialog re-renders
                      e.stopPropagation();
                    }}
                    onMouseLeave={(e) => {
                      // CRITICAL FIX: Stop event propagation to prevent Dialog re-renders
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      // CRITICAL FIX: Stop event propagation to prevent Dialog re-renders
                      e.stopPropagation();
                    }}
                  />
                  
                  {/* LAYER 2A: Field Creation Overlay - ONLY when creating fields */}
                  {isCreatingField && (
                    <div 
                      className="absolute inset-0 cursor-crosshair"
                      style={{
                        pointerEvents: 'auto',
                        zIndex: 15
                      }}
                      onMouseDown={handleMouseDown}
                      onMouseMove={handleMouseMove}
                      onMouseUp={handleMouseUp}
                    >
                      {/* ZERO-RENDER: Visual selection rectangle with direct DOM manipulation */}
                      <div
                        ref={selectionDisplayRef}
                        className="absolute border-2 border-dashed border-blue-500 bg-blue-500/20"
                        style={{
                          display: 'none',
                          pointerEvents: 'none',
                          zIndex: 20
                        }}
                      />
                    </div>
                  )}
                  
                  {/* LAYER 2B: Field Interaction Overlay - ALWAYS active for field selection */}
                  <div 
                    className="absolute inset-0"
                    style={{
                      pointerEvents: 'none', // Base layer is non-interactive
                      zIndex: 10
                    }}
                  >
                    {/* Field overlays - each has its own pointer events */}
                    {showFields && currentPageFields.map(field => (
                      <FieldOverlay
                        key={field.id}
                        field={field}
                        isSelected={selectedFieldIdDisplay === field.id}
                        onSelect={() => handleFieldSelect(field.id)}
                        onDelete={() => deleteField(field.id)}
                      />
                    ))}
                  </div>
                  
                  {/* Help text */}
                  {isCreatingField && (
                    <div className="absolute top-4 left-1/2 transform -translate-x-1/2 bg-blue-600 text-white px-3 py-1 rounded-full text-sm shadow-lg z-20">
                      <MousePointer2 className="h-4 w-4 inline mr-1" />
                      Cliquez et glissez pour créer un champ
                    </div>
                  )}
                </div>
              </ScrollArea>
            </CardContent>
          </Card>
        </div>

        {/* Fields List - Compact width */}
        <div
          className="w-72 flex-shrink-0"
          onMouseMove={(e) => {
            // CRITICAL FIX: Stop mouse events from Fields List area
            e.stopPropagation();
          }}
          onMouseEnter={(e) => {
            e.stopPropagation();
          }}
          onMouseLeave={(e) => {
            e.stopPropagation();
          }}
        >
          <Card
            onMouseMove={(e) => {
              // CRITICAL FIX: Stop mouse events from Fields List Card
              e.stopPropagation();
            }}
            onMouseEnter={(e) => {
              e.stopPropagation();
            }}
            onMouseLeave={(e) => {
              e.stopPropagation();
            }}
          >
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm">Champs définis</CardTitle>
                {hasChanges && (
                  <Badge variant="outline" className="text-orange-600 border-orange-600 text-xs">
                    Non sauvegardé
                  </Badge>
                )}
              </div>
              {/* Save and Cancel buttons at the top */}
              <div className="flex space-x-2 pt-2">
                <Button
                  className="flex-1"
                  size="sm"
                  onClick={handleSave}
                  disabled={!hasChanges}
                  variant={hasChanges ? "default" : "outline"}
                >
                  <Save className="h-4 w-4 mr-2" />
                  Enregistrer {fields.length > 0 ? `(${fields.length})` : ''}
                </Button>

                {onCancel && (
                  <Button
                    className="flex-1"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      // IMMEDIATE CLOSE on cancel
                      console.log('Closing PdfFieldEditor immediately on cancel');
                      onCancel();
                    }}
                  >
                    Annuler
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent
              onMouseMove={(e) => {
                // CRITICAL FIX: Stop mouse events from Fields List CardContent
                e.stopPropagation();
              }}
              onMouseEnter={(e) => {
                e.stopPropagation();
              }}
              onMouseLeave={(e) => {
                e.stopPropagation();
              }}
            >
              <ScrollArea
                className="h-[calc(95vh-20rem)]"
                onMouseMove={(e) => {
                  // CRITICAL FIX: Stop mouse events from Fields List ScrollArea
                  e.stopPropagation();
                }}
                onMouseEnter={(e) => {
                  e.stopPropagation();
                }}
                onMouseLeave={(e) => {
                  e.stopPropagation();
                }}
              >
                <div className="space-y-2">
                  {fields.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8">
                      Aucun champ défini
                    </p>
                  ) : (
                    fields.map(field => (
                      <div
                        key={field.id}
                        className={`p-2 border rounded cursor-pointer ${
                          selectedFieldIdDisplay === field.id
                            ? 'border-blue-500 bg-blue-50'
                            : 'border-border'
                        }`}
                        onMouseDown={(e) => {
                          // AGGRESSIVE: Prevent event propagation
                          e.preventDefault();
                          e.stopPropagation();
                          // Use RAF to prevent render blocking
                          requestAnimationFrame(() => {
                            // Update ref immediately - NO re-render during mouse interaction
                            selectedFieldIdRef.current = field.id;
                            
                            React.startTransition(() => {
                              setSelectedFieldIdDisplay(field.id);
                              setCurrentPage(field.page);
                            });
                          });
                        }}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex-1">
                            <p className="font-medium text-sm">{field.name}</p>
                            <p className="text-xs text-muted-foreground">
                              Page {field.page}
                            </p>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onMouseDown={(e) => {
                              // AGGRESSIVE: Prevent ALL event propagation
                              e.preventDefault();
                              e.stopPropagation();
                              // Use RAF to prevent render blocking
                              requestAnimationFrame(() => {
                                deleteField(field.id);
                              });
                            }}
                            className="h-6 w-6 p-0 text-red-600"
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                                          ))
                    )}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>
          </div>
        </div>

      {/* New Field Dialog */}
      <BlurredDialog open={newFieldDialog.isOpen} onOpenChange={(open) => {
        if (!open) {
          React.startTransition(() => {
            setNewFieldDialog({ isOpen: false, name: '', bounds: null });
            setIsCreatingField(false); // Ensure creation mode is disabled
          });
          
          // ZERO-RENDER: Hide selection display with direct DOM manipulation
          if (selectionDisplayRef.current) {
            selectionDisplayRef.current.style.display = 'none';
          }
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouveau champ</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label htmlFor="field-name">Nom du champ</Label>
              <Input
                id="field-name"
                placeholder="ex: nom_patient, date_consultation"
                value={newFieldDialog.name}
                onChange={(e) => setNewFieldDialog(prev => ({ ...prev, name: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newFieldDialog.name.trim()) {
                    createField();
                  }
                }}
                autoFocus
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                React.startTransition(() => {
                  setNewFieldDialog({ isOpen: false, name: '', bounds: null });
                  setIsCreatingField(false); // Ensure creation mode is disabled
                });
                
                // ZERO-RENDER: Hide selection display with direct DOM manipulation
                if (selectionDisplayRef.current) {
                  selectionDisplayRef.current.style.display = 'none';
                }
              }}
            >
              Annuler
            </Button>
            <Button
              onClick={createField}
              disabled={!newFieldDialog.name.trim()}
            >
              Créer
            </Button>
          </DialogFooter>
        </DialogContent>
      </BlurredDialog>

    </div>
  );
});

// Set display name for debugging
PdfFieldEditor.displayName = 'PdfFieldEditor';

// CRITICAL FIX: Custom comparison to prevent re-renders from function prop changes
const PdfFieldEditorMemoized = React.memo(PdfFieldEditor, (prevProps, nextProps) => {
  // Only re-render if essential props have changed
  return (
    prevProps.pdfUrl === nextProps.pdfUrl &&
    prevProps.fileId === nextProps.fileId &&
    prevProps.templateName === nextProps.templateName &&
    // Deep compare existingMapping
    JSON.stringify(prevProps.existingMapping) === JSON.stringify(nextProps.existingMapping)
    // Skip function comparisons (onSave, onCancel) to prevent function recreation re-renders
  );
});

export default PdfFieldEditorMemoized;