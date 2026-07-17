'use client';

import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';

/**
 * Interactive Input demo for the style guide.
 * Client component because Textarea's character counter needs interactivity.
 */
export function InteractiveInputDemo() {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      {/* Standard Input */}
      <Card>
        <h3 className="text-h3">Text Input</h3>
        <div className="mt-4 space-y-4">
          <Input label="Default" placeholder="Type something…" helperText="This is helper text" />
          <Input label="With Error" placeholder="Invalid value" error="This field is required" />
          <Input label="Disabled" placeholder="Cannot edit" disabled />
        </div>
      </Card>

      {/* Textarea */}
      <Card>
        <h3 className="text-h3">Textarea</h3>
        <div className="mt-4 space-y-4">
          <Textarea
            label="With Counter"
            placeholder="Enter your text…"
            maxLength={200}
            showCount
            helperText="Maximum 200 characters"
          />
          <Textarea
            label="Error State"
            placeholder="Invalid content"
            error="Content is too short"
          />
          <Textarea label="Disabled" placeholder="Cannot edit" disabled />
        </div>
      </Card>
    </div>
  );
}
