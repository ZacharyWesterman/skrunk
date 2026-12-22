export default (field_name) => {
	return new Promise(resolve => {
		const page = environment.get_param('page') ?? 'home'

		api.get_json(`/config/tutorials/${page}${field_name ? '/' + field_name : ''}.json`).then(data => {
			data = data.reverse()
			let last_action = null

			function next_tut_info() {
				if (last_action) {
					eval(last_action)
					last_action = null
				}

				const action = data.pop()
				if (!action) {
					document.removeEventListener('click', next_tut_info)
					$.unfocus()
					resolve()
					return
				}

				last_action = action.then
				const field = document.querySelector(action.selector)
				if (!field || field.style.display === 'none') {
					// If for some reason the desired tutorial field isn't available,
					// just skip to the next tutorial page.
					next_tut_info()
					return
				}

				$.focus.message(`<p>${action.message}</p><i class="emphasis">Click any blank area to ${data.length ? 'continue' : 'exit'}...</i>`)
				$.focus(field)
			}
			document.addEventListener('click', next_tut_info)
			next_tut_info()
		})
	})
}
