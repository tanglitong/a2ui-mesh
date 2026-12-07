import { ComponentContext, GenericBinder, type SurfaceModel } from '@a2ui/web_core/v0_9';
import { defineComponent, h, onUnmounted, shallowRef, type PropType, type VNode } from 'vue';

import type { VueElementComponentImplementation } from './catalog.js';
import type { VueEditableDraftRuntime } from './editable-draft.js';
import type { VueRendererFormValidationStore } from './form-validation.js';

const DeferredChild = defineComponent({
  name: 'A2uiMeshDeferredChild',
  props: {
    basePath: { required: true, type: String },
    componentId: { required: true, type: String },
    surface: {
      required: true,
      type: Object as PropType<SurfaceModel<VueElementComponentImplementation>>,
    },
    draftRuntime: Object as PropType<VueEditableDraftRuntime | undefined>,
    formValidation: Object as PropType<VueRendererFormValidationStore | undefined>,
  },
  setup(props) {
    const componentModel = props.surface.componentsModel.get(props.componentId);
    if (componentModel === undefined) {
      throw new Error(`Component ${props.componentId} does not exist`);
    }
    const component = props.surface.catalog.components.get(componentModel.type);
    if (component === undefined) {
      throw new Error(`Unknown component ${componentModel.type}`);
    }
    const context = new ComponentContext(props.surface, props.componentId, props.basePath);
    const binder = new GenericBinder<Record<string, unknown>>(context, component.schema);
    const resolved = shallowRef<Record<string, unknown>>(binder.snapshot);
    const subscription = binder.subscribe((value) => {
      resolved.value = { ...value };
    });
    onUnmounted(() => {
      subscription.unsubscribe();
      binder.dispose();
    });
    const buildChild = (id: string, basePath = context.dataContext.path): VNode =>
      h(DeferredChild, {
        basePath,
        componentId: id,
        draftRuntime: props.draftRuntime,
        formValidation: props.formValidation,
        key: `${id}:${basePath}`,
        surface: props.surface,
      });
    return () =>
      component.render({
        buildChild,
        context,
        ...(props.draftRuntime === undefined ? {} : { draftRuntime: props.draftRuntime }),
        ...(props.formValidation === undefined ? {} : { formValidation: props.formValidation }),
        props: resolved.value,
      });
  },
});

export function createVueElementSurface(
  surface: SurfaceModel<VueElementComponentImplementation>,
  draftRuntime?: VueEditableDraftRuntime,
  formValidation?: VueRendererFormValidationStore,
) {
  return defineComponent({
    name: 'A2uiMeshVueElementSurface',
    setup: () => () =>
      h(DeferredChild, {
        basePath: '/',
        componentId: 'root',
        draftRuntime,
        formValidation,
        surface,
      }),
  });
}
