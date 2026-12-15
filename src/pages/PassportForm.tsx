import { CarCleaningWriteError } from '@/lib/carCleaningWrite';
import { SavedCarCleaningCarrier } from '@/components/car-cleaning/SavedCarCleaningCarrier';
/*
 * Open-Label Digital Product Passport Engine
 * Copyright (C) 2026 Open-Label.eu
 *
 * Licensed under the Open-Label Public License (OLPL) v1.0.
 * You may use, modify, and distribute this software under the terms
 * of the OLPL license.
 *
 * Interfaces displaying Digital Product Passports generated using
 * this software must display:
 *
 *     Powered by Open-Label.eu
 *
 * See LICENSE and NOTICE files for details.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/hooks/useAuth';
import { usePassports, usePassportById, useLatestPassportDefaults } from '@/hooks/usePassports';
import { categoryList } from '@/templates';
import type { ProductCategory } from '@/types/passport';
import type { Json } from '@/integrations/supabase/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { RichTextEditor } from '@/components/RichTextEditor';
import { ImageUpload } from '@/components/ImageUpload';
import { supabase } from '@/integrations/supabase/client';
import { CategoryQuestions } from '@/components/CategoryQuestions';
import { WineFields } from '@/components/WineFields';
import { WineAIAutofill } from '@/components/wine/WineAIAutofill';
import { ToyAIAutofill } from '@/components/toys/ToyAIAutofill';
import { GarmentAIAutofill } from '@/components/apparel/GarmentAIAutofill';
import { PassportPreview } from '@/components/PassportPreview';
import { CounterfeitProtection } from '@/components/CounterfeitProtection';
import { TranslationButton, type Translations } from '@/components/TranslationButton';
import { useAutoTranslate } from '@/hooks/useAutoTranslate';
import { ArrowLeft, Save, Loader2 } from 'lucide-react';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toDppLanguage } from '@/lib/dppLanguage';
import { pruneUnusedBatteryCapacity } from '@/lib/batteryCapacity';
import { validateCarCleaning } from '@/lib/carCleaning';
import { carCleaningValidationAttributes } from '@/lib/carCleaningAccessibility';
import { CAR_CLEANING_COPY } from '@/templates/carCleaning';
import { DETERGENTS_FORM_COPY } from '@/templates/detergents';

interface FormData {
  name: string;
  category: ProductCategory;
  image_url: string | null;
  description: string;
  language: string;
  category_data: Record<string, unknown>;
}

export default function PassportForm() {
  const { t, i18n } = useTranslation();
  const currentLanguage = toDppLanguage(i18n.language);
  const { id } = useParams<{ id: string }>();
  const isEditing = id && id !== 'new';
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { createPassport, updatePassport } = usePassports();
  const { data: existingPassport, isLoading: passportLoading } = usePassportById(isEditing ? id : undefined);
  const { toast } = useToast();

  const [formData, setFormData] = useState<FormData>({
    name: '',
    category: 'wine',
    image_url: null,
    description: '',
    language: 'en',
    category_data: {},
  });
  const [saving, setSaving] = useState(false);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const savedFormDataRef = useRef<string>('');
  // NEW-02: URLs of previously-attached passport-images to delete AFTER the
  // form is successfully saved. Discarding the form without saving leaves the
  // storage object intact (so the persisted DPP still resolves its image).
  const pendingImageDeletionsRef = useRef<string[]>([]);


  // Helper to update category_data
  const handleCategoryDataChange = useCallback((key: string, value: unknown) => {
    setFormData(prev => ({
      ...prev,
      category_data: { ...prev.category_data, [key]: value },
    }));
  }, []);

  // Auto-translate product name (for non-wine categories)
  const isNonWine = formData.category !== 'wine';
  const productNameValue = (formData.category_data.product_name as string) || '';
  const productNameTranslations = (formData.category_data.product_name_translations as Translations) || {};

  const handleProductNameTranslations = useCallback((translations: Translations) => {
    setFormData(prev => ({
      ...prev,
      category_data: { ...prev.category_data, product_name_translations: translations },
    }));
  }, []);

  const { isTranslating: isProductNameTranslating, markAsUserEdited: markProductNameEdited } = useAutoTranslate({
    value: productNameValue,
    sourceLanguage: currentLanguage,
    existingTranslations: productNameTranslations,
    onTranslationsGenerated: handleProductNameTranslations,
    enabled: isNonWine && formData.category !== 'textiles' && formData.category !== 'detergents' && !!productNameValue.trim(),
  });

  // Auto-translate description (for non-wine categories)
  const descriptionTranslations = (formData.category_data.description_translations as Translations) || {};

  const handleDescriptionTranslations = useCallback((translations: Translations) => {
    setFormData(prev => ({
      ...prev,
      category_data: { ...prev.category_data, description_translations: translations },
    }));
  }, []);

  const { isTranslating: isDescriptionTranslating, markAsUserEdited: markDescriptionEdited } = useAutoTranslate({
    value: formData.description,
    sourceLanguage: currentLanguage,
    existingTranslations: descriptionTranslations,
    onTranslationsGenerated: handleDescriptionTranslations,
    enabled: isNonWine && !!formData.description.trim(),
    debounceMs: 3000,
  });

  // Check if form has unsaved changes
  const hasUnsavedChanges = useCallback(() => {
    const currentData = JSON.stringify(formData);
    return currentData !== savedFormDataRef.current;
  }, [formData]);

  // Handle back navigation with unsaved changes check
  const handleBack = useCallback(() => {
    if (hasUnsavedChanges()) {
      setShowUnsavedDialog(true);
    } else {
      navigate('/dashboard');
    }
  }, [hasUnsavedChanges, navigate]);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  // Hydrate the form from server data exactly once per passport id.
  // Re-running on every refetch (e.g. window-focus) would clobber in-progress
  // edits and freshly uploaded images that haven't been saved yet.
  const hydratedForIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (existingPassport && hydratedForIdRef.current !== existingPassport.id) {
      hydratedForIdRef.current = existingPassport.id;
      const newFormData = {
        name: existingPassport.name,
        category: existingPassport.category,
        image_url: existingPassport.image_url,
        description: existingPassport.description || '',
        language: existingPassport.language,
        category_data: (existingPassport.category_data as Record<string, unknown>) || {},
      };
      setFormData(newFormData);
      // Store initial saved state
      savedFormDataRef.current = JSON.stringify(newFormData);
    }
  }, [existingPassport]);

  // For new passports, set initial saved state once
  useEffect(() => {
    if (!isEditing && savedFormDataRef.current === '') {
      savedFormDataRef.current = JSON.stringify(formData);
    }
  }, [isEditing, formData]);

  // Prefill identity fields (brand, manufacturer, auth rep, EU operator) from
  // the user's most recent passport when creating a new one. Per-category, and
  // never overwrites values the user has already entered.
  const { data: identityDefaults } = useLatestPassportDefaults(
    !isEditing ? formData.category : undefined
  );
  const prefilledForCategoryRef = useRef<string | null>(null);
  useEffect(() => {
    if (isEditing || !identityDefaults) return;
    if (prefilledForCategoryRef.current === formData.category) return;
    prefilledForCategoryRef.current = formData.category;

    setFormData(prev => {
      const merged = { ...prev.category_data };
      let changed = false;
      for (const [key, value] of Object.entries(identityDefaults)) {
        const current = merged[key];
        if (current === undefined || current === null || current === '') {
          merged[key] = value;
          changed = true;
        }
      }
      if (!changed) return prev;
      const next = { ...prev, category_data: merged };
      savedFormDataRef.current = JSON.stringify(next);
      return next;
    });
  }, [identityDefaults, isEditing, formData.category]);


  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    
    if (!formData.name.trim()) {
      toast({ title: t('common.error'), description: t('passport.enterProductName'), variant: 'destructive' });
      return;
    }

    if (formData.category === 'car_cleaning' && validateCarCleaning(formData.category_data).length > 0) {
      const key = 'carCleaning.validationSaveError';
      toast({ title: t('common.error'), description: t(key, CAR_CLEANING_COPY.validationSaveError), variant: 'destructive' });
      document.getElementById('car-cleaning-validation')?.focus();
      return;
    }

    // Template-`required` fields and toys image/description are NOT hard-blocks:
    // the form surfaces them via the "Missing mandatory fields" warning so the
    // user can still save and publish an incomplete DPP and iterate later.



    setSaving(true);
    try {
      // Battery: keep only the capacity (Ah or Wh) that matches the chosen unit.
      const savedCategoryData = formData.category === 'battery'
        ? pruneUnusedBatteryCapacity(formData.category_data)
        : formData.category_data;
      const submitData = {
        ...formData,
        category_data: savedCategoryData as Json,
      };
      let savedPassport: { id: string; public_slug?: string | null } | null = null;
      if (isEditing) {
        savedPassport = await updatePassport.mutateAsync({ id, ...submitData });
        toast({ title: t('common.success'), description: t('passport.updated') });
        savedFormDataRef.current = JSON.stringify(formData);
      } else {
        const newPassport = await createPassport.mutateAsync(submitData);
        savedPassport = newPassport;
        toast({ title: t('common.success'), description: t('passport.created') });
        savedFormDataRef.current = JSON.stringify(formData);
        // NEW-03: DO NOT navigate yet — the counterfeit send-and-persist
        // step below must run first so /edit doesn't hydrate a row that
        // is missing counterfeit_request_sent_at.
      }

      // NEW-02 / NEW-02-R: flush deferred storage deletions now that the
      // DPP row is persisted with the new image_url. Only delete objects the
      // current user owns AND only when no other passport row of the same
      // user still references that URL (duplicated passports share image
      // objects — deleting one would break the other). Best-effort cleanup.
      if (formData.category !== 'car_cleaning' && user && pendingImageDeletionsRef.current.length > 0) {
        const marker = '/storage/v1/object/public/passport-images/';
        const pending = pendingImageDeletionsRef.current.slice();
        pendingImageDeletionsRef.current = [];

        // Find URLs still referenced by any of this user's passports.
        let stillReferenced = new Set<string>();
        try {
          const { data: refs } = await supabase
            .from('passports')
            .select('image_url')
            .eq('user_id', user.id)
            .in('image_url', pending);
          stillReferenced = new Set(
            (refs ?? [])
              .map((r) => r.image_url)
              .filter((u): u is string => !!u)
          );
        } catch (err) {
          // If we can't verify references, err on the safe side and skip
          // deletion entirely — orphan cleanup is best-effort.
          console.warn('Skipping image cleanup (reference query failed):', err);
          stillReferenced = new Set(pending);
        }

        const paths = pending
          .filter((u) => !stillReferenced.has(u))
          .map((u) => {
            const idx = u.indexOf(marker);
            if (idx === -1) return null;
            const p = u.slice(idx + marker.length).split('?')[0];
            return p.startsWith(`${user.id}/`) ? p : null;
          })
          .filter((p): p is string => !!p);

        if (paths.length > 0) {
          try {
            await supabase.storage.from('passport-images').remove(paths);
          } catch (err) {
            console.warn('Failed to flush deferred image deletions:', err);
          }
        }
      }

      // BUG-10 / NEW-03: dispatch counterfeit protection email after a
      // successful save whenever the toggle is on and no request has been
      // sent yet. The timestamp is persisted before we navigate so the
      // create-flow doesn't re-send on the next save.
      const cfEnabled = formData.category_data.counterfeit_protection_enabled === true;
      const cfAlreadySent = !!formData.category_data.counterfeit_request_sent_at;
      const slug = savedPassport?.public_slug;
      if (cfEnabled && !cfAlreadySent && slug && user?.email && savedPassport) {
        const requestedAt = new Date().toISOString();
        try {
          const { error } = await supabase.functions.invoke('send-counterfeit-request', {
            body: {
              userEmail: user.email,
              passportName: formData.name,
              passportUrl: `${window.location.origin}/p/${slug}`,
              requestedAt,
            },
          });
          if (error) throw error;
          const updatedCategoryData = {
            ...formData.category_data,
            counterfeit_request_sent_at: requestedAt,
          };
          await updatePassport.mutateAsync({
            id: savedPassport.id,
            ...submitData,
            category_data: updatedCategoryData as Json,
          });
          setFormData(prev => ({ ...prev, category_data: updatedCategoryData }));
          savedFormDataRef.current = JSON.stringify({ ...formData, category_data: updatedCategoryData });
        } catch (cfErr) {
          console.error('Counterfeit protection email failed:', cfErr);
          toast({
            title: t('common.error'),
            description: t('counterfeit.errorFailed', 'Failed to send counterfeit protection request'),
            variant: 'destructive',
          });
        }
      }

      // NEW-03: navigate to /edit only after all persistence completes,
      // so hydration always sees the final row (including sent_at).
      if (!isEditing && savedPassport) {
        navigate(`/passport/${savedPassport.id}/edit`, { replace: true });
      }
    } catch (error: unknown) {
      toast({ title: t('common.error'), description: error instanceof CarCleaningWriteError ? t(error.code === 'identity' ? 'carCleaning.identityHelp' : 'carCleaning.validationSaveError') : error instanceof Error ? error.message : String(error), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  // Keyboard shortcut: ⌘+S (Mac) or Ctrl+S (Windows)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        handleSubmit();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [formData, saving]);

  // BUG-13: warn the user before they close the tab / navigate away with
  // unsaved edits. Only attaches while the form is actually dirty so we
  // don't nag on a pristine passport.
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges()) {
        e.preventDefault();
        // Legacy Chrome still requires setting returnValue.
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  if (authLoading || (isEditing && passportLoading)) {
    return (
      <div className="min-h-screen bg-muted/30 p-8">
        <div className="max-w-3xl mx-auto space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  // Show preview for all categories
  const showPreview = true;

  return (
    <>
      {/* Unsaved changes dialog */}
      <AlertDialog open={showUnsavedDialog} onOpenChange={setShowUnsavedDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('passport.unsavedChanges')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('passport.unsavedChangesDesc')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => navigate('/dashboard')}>
              {t('passport.leaveWithoutSaving')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="min-h-screen bg-muted/30">
        <header className="border-b bg-background sticky top-0 z-10">
          <div className="container mx-auto px-3 sm:px-4 py-3 sm:py-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-4 min-w-0">
              <Button variant="ghost" size="icon" onClick={handleBack} aria-label={t('common.back')} className="shrink-0">
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <h1 className="text-lg sm:text-xl font-semibold truncate">
                {isEditing ? t('passport.editTitle') : t('passport.createTitle')}
              </h1>
            </div>
            <div className="flex items-center gap-2 sm:gap-4 shrink-0">
              <LanguageSwitcher />
              <Button type="submit" form="passport-form" aria-label={isEditing ? t('passport.saveChanges') : t('common.create')} disabled={saving} size="sm" className="gap-1 sm:gap-2 sm:size-default">
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span className="hidden sm:inline">{t('passport.saving')}</span>
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    <span className="hidden sm:inline">{isEditing ? t('passport.saveChanges') : t('common.create')}</span>
                    <span className="hidden md:inline ml-1 text-xs opacity-60">⌘S</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </header>

      <main className="container mx-auto px-4 py-8">
        <div className={`flex gap-8 ${showPreview ? 'lg:flex-row flex-col' : ''}`}>
          {/* Form Section */}
          <div className={showPreview ? 'flex-1 min-w-0' : 'max-w-3xl mx-auto w-full'}>
            <form id="passport-form" onSubmit={handleSubmit} className="space-y-6">
              {formData.category === 'car_cleaning' && existingPassport?.public_slug && <SavedCarCleaningCarrier
                slug={existingPassport.public_slug}
                productName={typeof existingPassport.category_data === 'object' && existingPassport.category_data && !Array.isArray(existingPassport.category_data) && typeof existingPassport.category_data.product_name === 'string' ? existingPassport.category_data.product_name : ''}
              />}
              {/* Basic Information */}
              <Card>
                <CardHeader>
                  <CardTitle>{t('passport.basicInfo')}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="name">{t('passport.dppName')} *</Label>
                    <Input
                      id="name"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder={t('passport.dppNamePlaceholder')}
                    />
                    <p className="text-xs text-muted-foreground">{t('passport.dppNameHelp')}</p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="category">{t('passport.category')} *</Label>
                    <Select
                      value={formData.category}
                      onValueChange={(value: ProductCategory) => 
                        setFormData({ ...formData, category: value, category_data: {} })
                      }
                    >
                      <SelectTrigger id="category">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {categoryList.map((cat) => (
                          <SelectItem key={cat.value} value={cat.value}>
                            <span className="flex items-center gap-2">
                              <span>{cat.icon}</span>
                              <span>{t(`categories.${cat.value}`)}</span>
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>

              {/* AI Autofill Button - between Basic Info and Product Image */}
              {(formData.category === 'wine' || formData.category === 'toys' || formData.category === 'textiles') && (() => {
                const handleAutofill = (extractedData: Record<string, unknown>) => {
                  setFormData(prev => ({
                    ...prev,
                    category_data: { ...prev.category_data, __ai_autofill: extractedData },
                  }));
                };
                const handleAutofillMeta = async (meta: { dppName?: string; productImageBase64?: string }) => {
                  const updates: Partial<FormData> = {};
                  if (meta.dppName && !formData.name.trim()) {
                    updates.name = meta.dppName;
                  }
                  if (meta.productImageBase64 && user) {
                    try {
                      const res = await fetch(meta.productImageBase64);
                      const blob = await res.blob();
                      const ext = blob.type.split('/')[1] || 'jpg';
                      const fileName = `${Date.now()}-ai-product.${ext}`;
                      const filePath = `${user.id}/${fileName}`;
                      const { error: uploadError } = await supabase.storage
                        .from('passport-images')
                        .upload(filePath, blob);
                      if (!uploadError) {
                        const { data: urlData } = supabase.storage
                          .from('passport-images')
                          .getPublicUrl(filePath);
                        updates.image_url = urlData.publicUrl;
                      }
                    } catch (e) {
                      console.error('Failed to upload AI product image:', e);
                    }
                  }
                  if (Object.keys(updates).length > 0) {
                    setFormData(prev => ({ ...prev, ...updates }));
                  }
                };
                if (formData.category === 'wine') {
                  return <WineAIAutofill onAutofill={handleAutofill} onAutofillMeta={handleAutofillMeta} />;
                }
                if (formData.category === 'textiles') {
                  return <GarmentAIAutofill onAutofill={handleAutofill} onAutofillMeta={handleAutofillMeta} />;
                }
                return <ToyAIAutofill onAutofill={handleAutofill} onAutofillMeta={handleAutofillMeta} />;
              })()}

              {/* Product Image - right after basic information */}
              <Card>
                <CardHeader>
                  <CardTitle>
                    {formData.category === 'detergents'
                      ? t('detergents.form.packagingImageLabel', DETERGENTS_FORM_COPY.packagingImageLabel)
                      : t('passport.productImage')}
                  </CardTitle>
                  {formData.category === 'detergents' && (
                    <p className="text-xs text-muted-foreground">
                      {t('detergents.form.packagingImageHelp', DETERGENTS_FORM_COPY.packagingImageHelp)}
                    </p>
                  )}
                </CardHeader>
                <CardContent>
                  <ImageUpload
                    value={formData.image_url}
                    onChange={(url) => setFormData((prev) => ({ ...prev, image_url: url }))}
                    onPendingDelete={(previousUrl) => {
                      if (previousUrl) pendingImageDeletionsRef.current.push(previousUrl);
                    }}
                  />

                </CardContent>
              </Card>

              {/* Wine-specific fields */}
              {formData.category === 'wine' && (
                <WineFields
                  data={(formData.category_data as Record<string, unknown>) || {}}
                  onChange={(data) => setFormData((prev) => ({ ...prev, category_data: data }))}
                />
              )}

              {/* Product Name & Description for non-wine categories */}
              {formData.category !== 'wine' && (
                <>
                  {/* Product Name with translations */}
                  {formData.category !== 'textiles' && formData.category !== 'detergents' && <Card>
                    <CardHeader>
                      <CardTitle>{t('passport.productName')}</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      <div className="flex items-center gap-1.5">
                        <Label htmlFor="product_name">{t('passport.productName')}</Label>
                        {isProductNameTranslating && <span className="text-xs text-muted-foreground animate-pulse">{t('translation.autoTranslating')}</span>}
                      </div>
                      <div className="flex gap-2">
                        <Input
                          id="product_name"
                          {...carCleaningValidationAttributes(formData.category === 'car_cleaning' ? validateCarCleaning(formData.category_data) : [], 'product_name')}
                          value={productNameValue}
                          onChange={(e) => handleCategoryDataChange('product_name', e.target.value)}
                          placeholder={t('passport.productNamePlaceholder')}
                          className="flex-1"
                        />
                        <TranslationButton
                          value={productNameValue}
                          sourceLanguage={currentLanguage}
                          translations={productNameTranslations}
                          onSave={(translations) => {
                            Object.keys(translations).forEach(lang => markProductNameEdited(lang));
                            handleCategoryDataChange('product_name_translations', translations);
                          }}
                          fieldLabel={t('passport.productName')}
                          disabled={!productNameValue}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">{t('passport.productNameHelp')}</p>
                    </CardContent>
                  </Card>}

                  {/* Product Description with translations */}
                  <Card>
                    <CardHeader>
                      <div className="flex items-center gap-1.5">
                        <CardTitle>{t('passport.productDescription')}</CardTitle>
                        {isDescriptionTranslating && <span className="text-xs text-muted-foreground animate-pulse">{t('translation.autoTranslating')}</span>}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <RichTextEditor
                        content={formData.description}
                        onChange={(content) => setFormData((prev) => ({ ...prev, description: content }))}
                        placeholder={t('passport.descriptionPlaceholder')}
                      />
                      <div className="flex justify-end">
                        <TranslationButton
                          value={formData.description.replace(/<[^>]*>/g, '')}
                          sourceLanguage={currentLanguage}
                          translations={descriptionTranslations}
                          onSave={(translations) => {
                            Object.keys(translations).forEach(lang => markDescriptionEdited(lang));
                            handleCategoryDataChange('description_translations', translations);
                          }}
                          fieldLabel={t('passport.productDescription')}
                          disabled={!formData.description.trim()}
                          size="sm"
                        />
                      </div>
                    </CardContent>
                  </Card>
                </>
              )}

              {/* Category-Specific Questions (skip for wine - has its own WineFields) */}
              {formData.category !== 'wine' && (
                <div>
                  <CategoryQuestions
                    category={formData.category}
                    data={(formData.category_data as Record<string, unknown>) || {}}
                    onChange={(data) => setFormData((prev) => ({ ...prev, category_data: data }))}
                    extraMissingRequired={(() => {
                      const extras: { section: string; label: string }[] = [];
                      const productSection = t('passport.productInfo', 'Product information');
                      if (!formData.name.trim()) {
                        // The internal DPP name, listed under its own label so it is not
                        // confused with a template's public Product Name question.
                        extras.push({ section: productSection, label: t('passport.dppName', 'DPP Name (internal only)') });
                      }
                      if (formData.category === 'detergents' && !formData.image_url) {
                        const cd = (formData.category_data as Record<string, unknown>) || {};
                        if (cd.dpp_profile === 'annex_vi' && cd.detergent_scope === 'yes') {
                          extras.push({
                            section: t('detergents.sections.annex_identity.title', 'Annex VI: product identity and manufacturer statement'),
                            label: t('detergents.form.packagingImageLabel', DETERGENTS_FORM_COPY.packagingImageLabel),
                          });
                        }
                      }
                      if (formData.category === 'toys') {
                        if (!formData.image_url) {
                          extras.push({ section: productSection, label: t('passport.productImage', 'Product Image') });
                        }
                        const descPlain = formData.description.replace(/<[^>]*>/g, '').trim();
                        if (!descPlain) {
                          extras.push({ section: productSection, label: t('passport.description', 'Description') });
                        }
                      }
                      return extras;
                    })()}
                  />
                </div>
              )}

              {/* Counterfeit Protection - always last */}
              <CounterfeitProtection
                passportName={formData.name}
                passportSlug={existingPassport?.public_slug ?? null}
                userEmail={user?.email}
                enabled={formData.category_data.counterfeit_protection_enabled === true}
                requestSentAt={(formData.category_data.counterfeit_request_sent_at as string | undefined) ?? null}
                onChange={(enabled) => setFormData((prev) => ({
                  ...prev,
                  category_data: {
                    ...prev.category_data,
                    counterfeit_protection_enabled: enabled,
                  },
                }))}
              />

              {/* Actions - Mobile only */}
              <div className="flex gap-4 justify-end lg:hidden">
                <Button type="button" variant="outline" onClick={() => navigate('/dashboard')}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={saving} className="gap-2">
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t('passport.saving')}
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      {isEditing ? t('passport.saveChanges') : t('common.create')}
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>

          {/* Preview Section - All categories */}
          {showPreview && (
            <aside className="lg:w-80 w-full lg:sticky lg:top-24 lg:self-start">
              <PassportPreview formData={formData} />
            </aside>
          )}
        </div>
      </main>
    </div>
    </>
  );
}
