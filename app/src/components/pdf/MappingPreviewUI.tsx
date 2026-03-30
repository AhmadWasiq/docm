import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Loader2 } from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';

interface MappingPreviewUIProps {
  mapping: Record<string, string>;
  isLoading?: boolean;
  onConfirm: (mapping: Record<string, string>) => void;
  onCancel: () => void;
}

const MappingPreviewUI: React.FC<MappingPreviewUIProps> = ({
  mapping,
  isLoading = false,
  onConfirm,
  onCancel
}) => {
  const [editedMapping, setEditedMapping] = useState<Record<string, string>>(mapping);

  const handleInputChange = (key: string, value: string) => {
    setEditedMapping(prev => ({
      ...prev,
      [key]: value
    }));
  };

  const handleConfirm = () => {
    onConfirm(editedMapping);
  };

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Vérification des données</CardTitle>
        <CardDescription>
          Veuillez vérifier les données qui seront insérées dans le PDF.
          Vous pouvez modifier les valeurs si nécessaire avant de confirmer.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-[400px] pr-4">
          <div className="space-y-4">
            {Object.entries(editedMapping).map(([placeholder, value]) => (
              <div key={placeholder} className="space-y-2">
                <div className="font-medium text-sm">{placeholder}</div>
                <Input 
                  value={value} 
                  onChange={e => handleInputChange(placeholder, e.target.value)}
                  className="w-full"
                  disabled={isLoading}
                />
              </div>
            ))}
          </div>
        </ScrollArea>
      </CardContent>
      <CardFooter className="flex justify-end gap-2">
        <Button
          variant="outline"
          onClick={onCancel}
          disabled={isLoading}
        >
          Annuler
        </Button>
        <Button
          onClick={handleConfirm}
          disabled={isLoading}
        >
          {isLoading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Traitement...
            </>
          ) : (
            'Confirmer et générer le PDF'
          )}
        </Button>
      </CardFooter>
    </Card>
  );
};

export default MappingPreviewUI; 